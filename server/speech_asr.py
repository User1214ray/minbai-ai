"""Qwen3-ASR-Flash adapter: user-submitted WAV to text plus language annotations."""
import base64

from dialect_registry import REGISTRY
from speech_transport import speech_request

AUTO = "auto"


def asr_options(language):
    """Explicit choices map through the registry; auto sends no language, as the docs advise for mixed speech."""
    options = {"enable_itn": False}
    if language != AUTO:
        options["language"] = REGISTRY.by_id["mandarin" if language == "zh" else language]["capabilities"]["asr"]["language"]
    return options


def parse_transcription(body):
    try:
        message = body["choices"][0]["message"]
        text = message["content"]
    except (KeyError, IndexError, TypeError):
        return "", []
    tags = []
    for annotation in (message.get("annotations") or []) if isinstance(message, dict) else []:
        if isinstance(annotation, dict) and isinstance(annotation.get("language"), str):
            if annotation["language"] not in tags:
                tags.append(annotation["language"])
    return (text if isinstance(text, str) else ""), tags


async def transcribe(audio_uri, language=AUTO, *, requester=None):
    """Return {"status":"ok","text","languageTags"} or a failure dict."""
    body = await (requester or speech_request)(REGISTRY.providers["asr"]["path"], {
        "model": REGISTRY.providers["asr"]["model"], "stream": False, "asr_options": asr_options(language),
        "messages": [{"role": "user", "content": [{"type": "input_audio", "input_audio": {"data": audio_uri}}]}],
    })
    if body.get("status") == "error":
        return body
    text, tags = parse_transcription(body)
    if not text.strip():
        return {"status": "error", "kind": "empty", "message": "没有听清，请再录一次或直接打字。", "http": 422}
    return {"status": "ok", "text": text.strip(), "languageTags": tags}


def data_uri(raw):
    return "data:audio/wav;base64," + base64.b64encode(raw).decode("ascii")
