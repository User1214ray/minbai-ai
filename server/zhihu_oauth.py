"""Optional contest authorization without collecting Zhihu account data."""
from dataclasses import dataclass
from hmac import compare_digest, digest
import os
from secrets import token_urlsafe
from time import monotonic, time
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
import httpx

from explanations import ca_bundle


router = APIRouter()
AUTHORIZE = "https://openapi.zhihu.com/authorize"
TOKEN = "https://openapi.zhihu.com/access_token"
PENDING_COOKIE = "__Host-reader_zhihu_pending"
SESSION_COOKIE = "__Host-reader_zhihu_session"
PENDING_SECONDS = 1500
MAX_SESSION_SECONDS = 3600
CAPACITY = 2048
HEADERS = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
used_states: dict[str, int] = {}
sessions: dict[str, float] = {}


@dataclass(frozen=True)
class Settings:
    app_id: str
    app_key: str
    redirect_uri: str
    origin: str


def settings():
    app_id = os.getenv("ZHIHU_OAUTH_APP_ID", "").strip()
    app_key = os.getenv("ZHIHU_OAUTH_APP_KEY", "").strip()
    redirect_uri = os.getenv("ZHIHU_OAUTH_REDIRECT_URI", "").strip()
    try:
        url = urlsplit(redirect_uri)
        valid = (url.scheme == "https" and url.hostname and not url.username
                 and not url.password and url.path == "/auth/callback"
                 and not url.query and not url.fragment)
    except ValueError:
        return None
    if app_id and app_key and valid:
        return Settings(app_id, app_key, redirect_uri, f"https://{url.netloc}")
    return None


def redirect(path):
    return RedirectResponse(path, status_code=303, headers=HEADERS)


def status_error(status, message):
    return JSONResponse({"status": "error", "message": message}, status_code=status, headers=HEADERS)


def set_cookie(response, cookie, value, lifetime):
    response.set_cookie(cookie, value, max_age=lifetime, secure=True, httponly=True, samesite="lax")


def clear_cookie(response, cookie):
    response.delete_cookie(cookie, secure=True, httponly=True, samesite="lax")


def state_signature(config, payload):
    purpose = f"reader-zhihu-pending\n{config.app_id}\n{config.redirect_uri}\n"
    return digest(config.app_key.encode(), (purpose + payload).encode(), "sha256").hex()


def start_state(config):
    state = token_urlsafe(32)
    payload = f"{int(time()) + PENDING_SECONDS}.{state}"
    return state, f"{payload}.{state_signature(config, payload)}"


def claim_state(config, cookie, state):
    if not state.isascii() or not 0 < len(state) <= 64 or not cookie.isascii() or len(cookie) > 160:
        return False
    expiry, separator, rest = cookie.partition(".")
    expected, signature_separator, signature = rest.partition(".")
    if (not separator or not signature_separator or not expiry.isdecimal()
            or not compare_digest(expected, state)
            or not compare_digest(state_signature(config, f"{expiry}.{expected}"), signature)):
        return False
    now = int(time())
    if int(expiry) <= now:
        return False
    for key, expires in tuple(used_states.items()):
        if expires <= now:
            used_states.pop(key, None)
    if state in used_states or len(used_states) >= CAPACITY:
        return False
    used_states[state] = int(expiry)
    return True


async def exchange(config, code):
    form = {
        "app_id": config.app_id, "app_key": config.app_key,
        "grant_type": "authorization_code", "redirect_uri": config.redirect_uri, "code": code,
    }
    try:
        async with httpx.AsyncClient(timeout=12, verify=ca_bundle()) as client:
            response = await client.post(TOKEN, data=form)
        if not response.is_success:
            return 0
        result = response.json()
        if not isinstance(result, dict):
            return 0
        body = result if result.get("access_token") else result.get("data", result.get("Data"))
        if not isinstance(body, dict) or not isinstance(body.get("access_token"), str) or not body["access_token"]:
            return 0
        return max(0, min(MAX_SESSION_SECONDS, int(body["expires_in"])))
    except (httpx.HTTPError, KeyError, ValueError, TypeError, OverflowError):
        return 0


@router.get("/api/v1/auth/zhihu")
async def zhihu_status(request: Request):
    enabled = settings() is not None
    existing = sessions.get(request.cookies.get(SESSION_COOKIE, ""), 0)
    return JSONResponse({"configured": enabled, "connected": enabled and existing > monotonic()}, headers=HEADERS)


@router.post("/auth/zhihu/start")
async def zhihu_start(request: Request):
    config = settings()
    if config is None:
        return status_error(503, "知乎授权尚未配置，仍可直接试读。")
    if request.headers.get("origin") != config.origin:
        return status_error(403, "请从明白 AI 首页发起知乎授权。")
    state, cookie = start_state(config)
    query = urlencode({"app_id": config.app_id, "redirect_uri": config.redirect_uri,
                       "response_type": "code", "state": state})
    response = redirect(f"{AUTHORIZE}?{query}")
    set_cookie(response, PENDING_COOKIE, cookie, PENDING_SECONDS)
    return response


@router.head("/auth/callback")
async def zhihu_callback_ready():
    # Render can probe the callback while waking the service. Only GET may consume it.
    return Response(status_code=200, headers=HEADERS)


@router.get("/auth/callback")
async def zhihu_callback(request: Request):
    config = settings()
    attempt = request.cookies.get(PENDING_COOKIE, "")
    state = request.query_params.get("state") or ""
    if config is None or not claim_state(config, attempt, state):
        return redirect("/?zhihu_auth=unverified")
    code = request.query_params.get("authorization_code") or request.query_params.get("code") or ""
    lifetime = await exchange(config, code) if 0 < len(code) <= 2048 else 0
    if not lifetime:
        response = redirect("/?zhihu_auth=failed")
    else:
        now = monotonic()
        for key, expires in tuple(sessions.items()):
            if expires <= now:
                sessions.pop(key, None)
        sessions.pop(request.cookies.get(SESSION_COOKIE, ""), None)
        if len(sessions) >= CAPACITY:
            response = redirect("/?zhihu_auth=failed")
        else:
            session = token_urlsafe(32)
            sessions[session] = now + lifetime
            response = redirect("/?zhihu_auth=connected")
            set_cookie(response, SESSION_COOKIE, session, lifetime)
    clear_cookie(response, PENDING_COOKIE)
    return response


@router.post("/auth/zhihu/logout")
async def zhihu_logout(request: Request):
    config = settings()
    if config is None or request.headers.get("origin") != config.origin:
        return status_error(403, "请从明白 AI 首页退出授权会话。")
    sessions.pop(request.cookies.get(SESSION_COOKIE, ""), None)
    response = redirect("/")
    clear_cookie(response, SESSION_COOKIE)
    clear_cookie(response, PENDING_COOKIE)
    return response
