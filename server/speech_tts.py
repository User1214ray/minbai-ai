"""Qwen3-TTS-Flash adapter: synthesize a voice and police where the audio may come from."""
from urllib.parse import urlsplit

import httpx

from dialect_registry import REGISTRY
from explanations import ca_bundle
from speech_transport import failure, speech_request

MAX_CHARS = 600
MAX_AUDIO_BYTES = 8_000_000
MAX_REDIRECTS = 3


def voice_for(dialect_id):
    return REGISTRY.voice(dialect_id)


def approved_audio_url(url):
    """Accept only provider result hosts and return them as https."""
    if not isinstance(url, str):
        return ""
    parsed = urlsplit(url)
    host = parsed.hostname or ""
    if (parsed.scheme in ("http", "https") and parsed.netloc == parsed.hostname
            and any(pattern.fullmatch(host) for pattern in REGISTRY.audio_hosts())):
        return parsed._replace(scheme="https").geturl()
    return ""


async def synthesize(text, dialect_id="mandarin", *, requester=None):
    voice = voice_for(dialect_id)
    if not voice or REGISTRY.by_id[dialect_id]["capabilities"]["tts"]["status"] not in ("verified", "prototype", "pending"):
        return failure("rejected", detail="voice-not-available")
    body = await (requester or speech_request)(REGISTRY.providers["tts"]["path"], {
        "model": REGISTRY.providers["tts"]["model"],
        "input": {"text": text, "voice": voice, "language_type": "Chinese"},
    }, limit=150_000)
    if body.get("status") == "error":
        return body
    url = approved_audio_url((body.get("output") or {}).get("audio", {}).get("url")
                             if isinstance(body.get("output"), dict) else "")
    if not url:
        return failure("response", detail="audio-host-rejected")
    return {"status": "ok", "url": url, "dialect": dialect_id, "voice": voice}


async def fetch_audio(url, *, max_bytes=MAX_AUDIO_BYTES, fetcher=None):
    """Download the audio following redirects by hand; every hop must stay on an approved host.

    Used for measurement and future proxying. The browser never hands us this URL.
    """
    current = approved_audio_url(url)
    if not current:
        return failure("rejected", detail="audio-host-rejected")
    try:
        async with (fetcher or httpx.AsyncClient(timeout=20.0, verify=ca_bundle(), follow_redirects=False)) as client:
            for _ in range(MAX_REDIRECTS + 1):
                async with client.stream("GET", current) as response:
                    if response.is_redirect:
                        location = response.headers.get("location", "")
                        current = approved_audio_url(location)
                        if not current:
                            return failure("rejected", detail="redirect-host-rejected")
                        continue
                    if not response.is_success:
                        return failure("service", detail=f"http-{response.status_code}")
                    raw = bytearray()
                    async for chunk in response.aiter_bytes():
                        raw.extend(chunk)
                        if len(raw) > max_bytes:
                            return failure("response", detail="too-large")
                    return {"status": "ok", "bytes": bytes(raw), "url": current}
            return failure("response", detail="too-many-redirects")
    except (httpx.TimeoutException, TimeoutError):
        return failure("timeout")
    except httpx.HTTPError:
        return failure("network")
