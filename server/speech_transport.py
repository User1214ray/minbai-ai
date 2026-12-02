"""Shared HTTPS transport for the speech providers.

Every request goes to an allow-listed Model Studio host over HTTPS with no redirect
following, a bounded response size and typed failures, so callers can tell a timeout
from a permission problem or a provider outage and offer an actionable message.
"""
import asyncio
import json
import os
from urllib.parse import urlsplit

import httpx

from explanations import ca_bundle

ALLOWED_HOSTS = ("dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com", "dashscope-us.aliyuncs.com")
ALLOWED_SUFFIX = ".maas.aliyuncs.com"

# kind -> (user message, HTTP status returned to the browser)
FAILURES = {
    "config": ("云端语音尚未配置，可以继续打字提问。", 503),
    "network": ("暂时连不上语音服务，请检查网络后再试，或直接打字。", 502),
    "timeout": ("语音服务响应超时，请再试一次，或直接打字。", 504),
    "auth": ("语音服务授权未通过，请联系站点管理员；文字提问不受影响。", 502),
    "rate": ("语音服务繁忙，请等几秒再试。", 429),
    "rejected": ("语音服务无法处理这段内容，请换一段再试，或直接打字。", 422),
    "service": ("云端语音暂不可用，请稍后重试；文字提问不受影响。", 502),
    "response": ("云端语音返回了无法识别的结果，请再试一次。", 502),
}


def failure(kind, **extra):
    message, status = FAILURES[kind]
    return {"status": "error", "kind": kind, "message": message, "http": status, **extra}


def allowed_host(host):
    """dashscope.aliyuncs.com and the documented {WorkspaceId}.{region}.maas.aliyuncs.com hosts."""
    return host in ALLOWED_HOSTS or (host.endswith(ALLOWED_SUFFIX) and host.count(".") in (3, 4))


def config():
    """Return (origin, key) for the speech provider, or ("", "") when unusable."""
    base = (os.getenv("READER_SPEECH_BASE_URL") or os.getenv("READER_AI_BASE_URL", "")).strip()
    parsed = urlsplit(base)
    host = parsed.hostname or ""
    if parsed.scheme != "https" or not allowed_host(host) or parsed.netloc != host:
        return "", ""
    key = (os.getenv("READER_SPEECH_API_KEY") or os.getenv("READER_AI_API_KEY", "")).strip()
    return f"https://{host}", key


async def speech_request(path, payload, *, limit=150_000, timeout=25.0):
    """POST JSON to the provider and return the parsed body, or a failure dict."""
    origin, key = config()
    if not key:
        return failure("config")
    headers = {"Authorization": f"Bearer {key}"}
    budget = httpx.Timeout(connect=5.0, read=timeout, write=10.0, pool=5.0)
    try:
        async with asyncio.timeout(timeout + 5), httpx.AsyncClient(timeout=budget, verify=ca_bundle(),
                                                                   follow_redirects=False) as client:
            async with client.stream("POST", origin + path, json=payload, headers=headers) as response:
                if response.is_redirect:
                    return failure("service", detail="unexpected-redirect")
                if response.status_code in (401, 403):
                    return failure("auth", detail=f"http-{response.status_code}")
                if response.status_code == 429:
                    return failure("rate", detail="http-429")
                if 400 <= response.status_code < 500:
                    return failure("rejected", detail=f"http-{response.status_code}")
                if not response.is_success:
                    return failure("service", detail=f"http-{response.status_code}")
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    raw.extend(chunk)
                    if len(raw) > limit:
                        return failure("response", detail="too-large")
    except httpx.TimeoutException:
        return failure("timeout")
    except TimeoutError:
        return failure("timeout")
    except httpx.HTTPError:
        return failure("network")
    try:
        value = json.loads(raw)
    except ValueError:
        return failure("response", detail="not-json")
    if not isinstance(value, dict):
        return failure("response", detail="not-object")
    return value


def stream_text(raw):
    """Join the text deltas of a server-sent-events response."""
    content = []
    for line in raw.decode("utf-8", "replace").splitlines():
        if not line.startswith("data:") or line[5:].strip() == "[DONE]":
            continue
        try:
            choices = json.loads(line[5:]).get("choices") or []
        except ValueError:
            continue
        if choices and isinstance(piece := choices[0].get("delta", {}).get("content"), str):
            content.append(piece)
    return {"text": "".join(content)}


async def speech_stream(path, payload, *, limit=150_000, timeout=25.0):
    """Like speech_request but accepts an SSE stream and returns {"text": ...}."""
    origin, key = config()
    if not key:
        return failure("config")
    budget = httpx.Timeout(connect=5.0, read=timeout, write=10.0, pool=5.0)
    try:
        async with asyncio.timeout(timeout + 5), httpx.AsyncClient(timeout=budget, verify=ca_bundle(),
                                                                   follow_redirects=False) as client:
            async with client.stream("POST", origin + path, json=payload,
                                     headers={"Authorization": f"Bearer {key}"}) as response:
                if response.is_redirect:
                    return failure("service", detail="unexpected-redirect")
                if response.status_code in (401, 403):
                    return failure("auth", detail=f"http-{response.status_code}")
                if response.status_code == 429:
                    return failure("rate", detail="http-429")
                if 400 <= response.status_code < 500:
                    return failure("rejected", detail=f"http-{response.status_code}")
                if not response.is_success:
                    return failure("service", detail=f"http-{response.status_code}")
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    raw.extend(chunk)
                    if len(raw) > limit:
                        break
                else:
                    return stream_text(raw)
                return failure("response", detail="too-large")
    except (httpx.TimeoutException, TimeoutError):
        return failure("timeout")
    except httpx.HTTPError:
        return failure("network")
