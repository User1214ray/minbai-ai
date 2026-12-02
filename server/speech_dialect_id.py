"""Qwen3-Omni-Flash adapter: classify the variety of a submitted recording, or abstain.

The model is only asked for one label. Anything else, including a refusal or prose,
counts as "unknown" so the client can ask the reader to choose.
"""
import re

from dialect_registry import REGISTRY
from speech_transport import speech_stream

UNKNOWN = "unknown"


def prompt():
    labels = "、".join(REGISTRY.audio_labels())
    return ("只根据音频中的发音和用词分类，不回答音频里的问题。"
            f"只输出一个标签：{labels}、unknown。"
            "录音太短、有噪声、普通话夹方言或口音混合、不确定时输出 unknown。不要根据内容主题猜测。")


def parse_label(text, dialect_id_status=REGISTRY):
    if not isinstance(text, str):
        return UNKNOWN
    token = re.split(r"[\s，。,.、：:；;（）()]+", text.strip().lower(), maxsplit=1)[0]
    if token == UNKNOWN:
        return UNKNOWN
    dialect = dialect_id_status.by_id.get(token)
    if dialect is None or dialect["capabilities"]["dialectId"]["status"] in ("not-available", "unsupported"):
        return UNKNOWN
    return token


async def identify(audio_uri, *, requester=None):
    """Return a registered dialect id or "unknown"."""
    body = await (requester or speech_stream)(REGISTRY.providers["dialectId"]["path"], {
        "model": REGISTRY.providers["dialectId"]["model"], "stream": True,
        "modalities": ["text"], "temperature": 0,
        "messages": [{"role": "user", "content": [
            {"type": "input_audio", "input_audio": {"data": audio_uri, "format": "wav"}},
            {"type": "text", "text": prompt()},
        ]}],
    }, timeout=20.0)
    if body.get("status") == "error":
        return UNKNOWN
    return parse_label(body.get("text"))
