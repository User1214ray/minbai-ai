from importlib import reload
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from main import app


ORIGIN = "https://reader.example"
CALLBACK = f"{ORIGIN}/auth/callback"


@pytest.fixture
def browser(monkeypatch):
    monkeypatch.setenv("ZHIHU_OAUTH_APP_ID", "test-app")
    monkeypatch.setenv("ZHIHU_OAUTH_APP_KEY", "test-key")
    monkeypatch.setenv("ZHIHU_OAUTH_REDIRECT_URI", CALLBACK)
    with TestClient(app, base_url=ORIGIN, follow_redirects=False) as client:
        yield client


def begin(browser):
    response = browser.post("/auth/zhihu/start", headers={"Origin": ORIGIN})
    assert response.status_code == 303
    location = urlsplit(response.headers["location"])
    assert (location.netloc, location.path) == ("openapi.zhihu.com", "/authorize")
    fields = parse_qs(location.query)
    assert fields["redirect_uri"] == [CALLBACK]
    assert fields["app_id"] == ["test-app"]
    assert "test-key" not in response.headers["location"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "Secure" in response.headers["set-cookie"]
    return fields["state"][0]


def test_disabled_and_cross_origin_start(browser, monkeypatch):
    assert browser.post("/auth/zhihu/start", headers={"Origin": "https://other.example"}).status_code == 403
    monkeypatch.delenv("ZHIHU_OAUTH_APP_KEY")
    assert browser.get("/api/v1/auth/zhihu").json() == {"configured": False, "connected": False}
    assert browser.post("/auth/zhihu/start", headers={"Origin": ORIGIN}).status_code == 503


@pytest.mark.parametrize("state_kind", ["missing", "wrong", "wrong_browser", "forged_cookie", "expired_cookie"])
def test_unbound_callback_stops_before_exchange(browser, monkeypatch, state_kind):
    import zhihu_oauth

    async def unexpected(*_args):
        pytest.fail("The server attempted to exchange an unbound authorization code")

    monkeypatch.setattr(zhihu_oauth, "exchange", unexpected)
    actual = begin(browser)
    params = {"authorization_code": "untrusted"}
    if state_kind == "wrong_browser":
        browser.cookies.clear()
        params["state"] = actual
    elif state_kind == "wrong":
        params["state"] = "mismatch"
    elif state_kind == "forged_cookie":
        signed = browser.cookies.get(zhihu_oauth.PENDING_COOKIE)
        browser.cookies.clear()
        browser.cookies.set(zhihu_oauth.PENDING_COOKIE, signed[:-1] + ("0" if signed[-1] != "0" else "1"),
                            domain="reader.example", path="/")
        params["state"] = actual
    elif state_kind == "expired_cookie":
        monkeypatch.setattr(zhihu_oauth, "time", lambda: 10**12)
        params["state"] = actual
    response = browser.get("/auth/callback", params=params)
    assert response.headers["location"] == "/?zhihu_auth=unverified"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert browser.get("/api/v1/auth/zhihu").json()["connected"] is False


def test_verified_exchange_is_single_use_and_logout_ends_session(browser, monkeypatch):
    import zhihu_oauth

    exchanged = []

    async def exchange(settings, code):
        exchanged.append((settings.app_id, settings.app_key, settings.redirect_uri, code))
        return 600

    monkeypatch.setattr(zhihu_oauth, "exchange", exchange)
    params = {"authorization_code": "one-time-value", "state": begin(browser)}
    response = browser.get("/auth/callback", params=params)
    assert response.headers["location"] == "/?zhihu_auth=connected"
    assert response.headers["cache-control"] == "no-store"
    assert browser.get("/api/v1/auth/zhihu").json() == {"configured": True, "connected": True}
    assert browser.get("/auth/callback", params=params).headers["location"] == "/?zhihu_auth=unverified"
    assert exchanged == [("test-app", "test-key", CALLBACK, "one-time-value")]
    assert browser.post("/auth/zhihu/logout", headers={"Origin": ORIGIN}).headers["location"] == "/"
    assert browser.get("/api/v1/auth/zhihu").json()["connected"] is False


def test_pending_authorization_can_resume_after_process_restart(browser, monkeypatch):
    import zhihu_oauth

    state = begin(browser)
    pending_cookie = browser.cookies.get(zhihu_oauth.PENDING_COOKIE)
    reloaded = reload(zhihu_oauth)
    restarted_app = FastAPI()
    restarted_app.include_router(reloaded.router)

    async def exchange(_config, code):
        assert code == "cold-start-code"
        return 600

    monkeypatch.setattr(reloaded, "exchange", exchange)
    with TestClient(restarted_app, base_url=ORIGIN, follow_redirects=False) as restarted:
        restarted.cookies.set(reloaded.PENDING_COOKIE, pending_cookie, domain="reader.example", path="/")
        probe = restarted.head("/auth/callback", params={"code": "cold-start-code", "state": state})
        assert probe.status_code == 200
        assert probe.headers["cache-control"] == "no-store"
        response = restarted.get("/auth/callback", params={"code": "cold-start-code", "state": state})
        assert response.headers["location"] == "/?zhihu_auth=connected"


@pytest.mark.parametrize("upstream", [{"code": 20000, "data": {"access_token": "discard-me", "expires_in": 3600}},
                                     {"code": 50000, "data": {"message": "private upstream detail"}}])
def test_callback_exchanges_code_using_official_form(browser, monkeypatch, upstream):
    import zhihu_oauth

    def token_endpoint(request):
        assert request.method == "POST"
        assert str(request.url) == "https://openapi.zhihu.com/access_token"
        assert request.headers["content-type"] == "application/x-www-form-urlencoded"
        assert parse_qs(request.content.decode()) == {
            "app_id": ["test-app"], "app_key": ["test-key"], "redirect_uri": [CALLBACK],
            "grant_type": ["authorization_code"], "code": ["zhihu-code"],
        }
        return httpx.Response(200, json=upstream)

    client = httpx.AsyncClient
    monkeypatch.setattr(zhihu_oauth.httpx, "AsyncClient",
                        lambda **kwargs: client(transport=httpx.MockTransport(token_endpoint), **kwargs))
    response = browser.get("/auth/callback", params={"code": "zhihu-code", "state": begin(browser)})
    outcome = "connected" if upstream["code"] == 20000 else "failed"
    assert response.headers["location"] == f"/?zhihu_auth={outcome}"
    assert "zhihu-code" not in str(response.headers)
    assert "discard-me" not in str(response.headers)
