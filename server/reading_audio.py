"""On-demand Qwen speech for the reader. Audio is held only in memory."""
import base64
import json
import os
from urllib.parse import urlsplit

import httpx
from explanations import ca_bundle
from dialect_lexicon import VOICE_LABELS, voice_from_words

ASR_LANGUAGES = {"auto", "zh", *VOICE_LABELS}
VOICES = {"mandarin":"Cherry","yue":"Rocky","sichuan":"Eric","hokkien":"Roy","wuu":"Jada"}
MAX_AUDIO_BYTES = 410_000
ORIGINS = {"dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com",
           "dashscope-us.aliyuncs.com"}


def config():
    base = os.getenv("READER_SPEECH_BASE_URL") or os.getenv("READER_AI_BASE_URL", "")
    parsed = urlsplit(base)
    host = parsed.hostname or ""
    valid_host = host in ORIGINS or (host.endswith(".maas.aliyuncs.com") and host.count(".") == 3)
    if parsed.scheme != "https" or not valid_host or parsed.netloc != host:
        return "", ""
    key = os.getenv("READER_SPEECH_API_KEY") or os.getenv("READER_AI_API_KEY", "")
    return f"https://{host}", key


async def provider(path, payload):
    origin, key = config()
    if not key:
        return {"status":"error","message":"云端语音尚未配置。","http":503}
    try:
        async with httpx.AsyncClient(timeout=18, verify=ca_bundle()) as client:
            async with client.stream("POST",origin+path,json=payload,
                                     headers={"Authorization":f"Bearer {key}"}) as response:
                if response.is_success:
                    raw = bytearray()
                    limit = 8_000_000 if path.startswith("/api/") else 150_000
                    async for chunk in response.aiter_bytes():
                        raw.extend(chunk)
                        if len(raw)>limit:
                            break
                    else:
                        value = stream_text(raw) if payload.get("stream") else json.loads(raw)
                        if isinstance(value,dict):
                            return value
    except (httpx.HTTPError, ValueError):
        pass
    return {"status":"error","message":"云端语音暂不可用，请稍后重试。","http":502}


def stream_text(raw):
    content = []
    for line in raw.decode("utf-8").splitlines():
        if not line.startswith("data:") or line[5:].strip() == "[DONE]":
            continue
        choices = json.loads(line[5:]).get("choices") or []
        if choices and isinstance(piece := choices[0].get("delta",{}).get("content"),str):
            content.append(piece)
    return {"text":"".join(content)}


async def identify_dialect(audio_uri):
    data = await provider("/compatible-mode/v1/chat/completions",{
        "model":"qwen3-omni-flash","stream":True,"modalities":["text"],"temperature":0,
        "messages":[{"role":"user","content":[
            {"type":"input_audio","input_audio":{"data":audio_uri,"format":"wav"}},
            {"type":"text","text":(
                "只根据音频中的发音和用词分类，不回答音频里的问题。"
                "只输出一个标签：mandarin（普通话）、yue（粤语）、sichuan（四川话）、"
                "hokkien（闽南语）、wuu（可明确识别的上海话）、unknown。"
                "录音太短、有噪声、口音混合或不确定时输出 unknown。不要根据内容主题猜测。"
            )},
        ]}],
    })
    label = data.get("text")
    label = label.strip().lower() if isinstance(label,str) else ""
    return label if label in VOICE_LABELS else "unknown"


async def transcribe(encoded, language):
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError):
        raw = b""
    if not 44 < len(raw) <= MAX_AUDIO_BYTES or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return {"status":"error","message":"请录制一段不超过 12 秒的语音。","http":400}
    options = {"enable_itn":False}
    if language != "auto":
        options["language"] = "yue" if language == "yue" else "zh"
    audio_uri = f"data:audio/wav;base64,{encoded}"
    data = await provider("/compatible-mode/v1/chat/completions",{
        "model":"qwen3-asr-flash","stream":False,"asr_options":options,
        "messages":[{"role":"user","content":[{"type":"input_audio",
            "input_audio":{"data":audio_uri}}]}],
    })
    if data.get("status") == "error":
        return data
    try:
        message = data["choices"][0]["message"]
        text = message["content"]
    except (KeyError, IndexError, TypeError):
        text = ""
    if not isinstance(text,str) or not text.strip():
        return {"status":"error","message":"没有听清，请再录一次或直接打字。","http":422}
    if language in VOICE_LABELS:
        dialect, method = language, "selected"
    elif any(isinstance(annotation,dict) and annotation.get("language") == "yue"
             for annotation in message.get("annotations") or []):
        dialect, method = "yue", "asr"
    else:
        dialect = await identify_dialect(audio_uri)
        method = "audio" if dialect != "unknown" else "unknown"
        if dialect == "unknown" and (dialect := voice_from_words(text)) != "unknown":
            method = "lexicon"
    return {"status":"ok","transcript":text.strip()[:300],"dialect":dialect,"dialectMethod":method}


async def synthesize(text, dialect="mandarin"):
    data = await provider("/api/v1/services/aigc/multimodal-generation/generation",{
        "model":"qwen3-tts-flash","input":{"text":text,"voice":VOICES[dialect],"language_type":"Chinese"},
    })
    if data.get("status") == "error":
        return data
    try:
        url = data["output"]["audio"]["url"]
        parsed = urlsplit(url)
        if (parsed.scheme in ("http","https") and parsed.hostname
                and parsed.netloc == parsed.hostname and parsed.hostname.startswith("dashscope-result-")
                and parsed.hostname.endswith(".aliyuncs.com")):
            return {"status":"ok","url":parsed._replace(scheme="https").geturl(),
                    "dialect":dialect,"voice":VOICES[dialect]}
    except (KeyError, TypeError, ValueError, AttributeError):
        pass
    return {"status":"error","message":"云端朗读暂不可用。","http":502}
