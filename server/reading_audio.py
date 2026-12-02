"""On-demand cloud speech for the reader: transcription with dialect evidence, and synthesis.

Audio is held only in memory. An explicit dialect choice always wins; automatic mode
collects evidence in order of strength (ASR language tag, audio model, reviewed cue
words) and keeps "unknown" when the evidence is weak or mixed.
"""
import base64
import binascii

from dialect_registry import REGISTRY
from dialect_lexicon import LEXICON, VOICE_LABELS
from speech_asr import AUTO, data_uri, transcribe as asr_transcribe
from speech_dialect_id import SHAOGUAN, identify as identify_audio, understand_question
from speech_tts import MAX_CHARS as TTS_MAX_CHARS, synthesize as tts_synthesize
from speech_transport import config
from wav_check import MAX_AUDIO_BYTES, MAX_SECONDS, validate_wav

ASR_LANGUAGES = {AUTO, "zh"} | set(dialect["id"] for dialect in REGISTRY.dialects
                                  if dialect["capabilities"]["asr"]["status"] in ("verified", "prototype", "pending"))
SELECTABLE = tuple(dialect["id"] for dialect in REGISTRY.dialects
                   if dialect["capabilities"]["asr"]["status"] in ("verified", "prototype", "pending"))
SPEAKABLE = tuple(dialect["id"] for dialect in REGISTRY.dialects
                  if dialect["capabilities"]["tts"]["status"] in ("verified", "prototype", "pending"))
DIALECT_HINT = {"yue": "yue"}
DIRECT_LANGUAGES = ASR_LANGUAGES | {SHAOGUAN}


def decode_audio(encoded):
    """Return raw WAV bytes or a failure dict for anything that is not valid base64 WAV."""
    if not isinstance(encoded, str) or len(encoded) > (MAX_AUDIO_BYTES + 2) // 3 * 4 + 4:
        return {"status": "error", "kind": "audio", "message": "录音大小不合适，请重新录制。", "http": 400}
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raw = b""
    return validate_wav(raw) or raw


def asr_tag_dialect(tags):
    """Map provider language tags to a registered dialect. Cantonese mixed with another
    language counts as mixed speech; other combinations carry no dialect evidence."""
    hits = {DIALECT_HINT[tag] for tag in tags if tag in DIALECT_HINT}
    if len(hits) == 1 and len(tags) == 1:
        return hits.pop()
    return "mixed" if hits else "unknown"


async def decide_dialect(text, audio_uri, tags, language, identifier=None):
    """Return (dialect, method, note). An explicit choice is final and costs no extra request."""
    if language != AUTO:
        return language, "selected", ""
    tag = asr_tag_dialect(tags)
    if tag == "mixed":
        return "unknown", "mixed", "录音里像是不止一种话，请选择一种，或按普通话提问。"
    if tag != "unknown":
        return tag, "asr", ""
    dialect = await (identifier or identify_audio)(audio_uri)
    if dialect != "unknown":
        return dialect, "audio", ""
    dialect = LEXICON.voice_from_words(text)
    if dialect != "unknown":
        return dialect, "lexicon", "根据用词推测，请确认。"
    return "unknown", "unknown", "没能确定是哪种话，可以手动选择，或按普通话提问。"


async def transcribe(encoded, language=AUTO, *, asr=None, identifier=None):
    language = "mandarin" if language == "zh" else language
    raw = decode_audio(encoded)
    if isinstance(raw, dict):
        return raw
    audio_uri = data_uri(raw)
    result = await (asr or asr_transcribe)(audio_uri, language)
    if result.get("status") == "error":
        return result
    text = result["text"][:300]
    dialect, method, note = await decide_dialect(text, audio_uri, result["languageTags"], language, identifier)
    reply = {"status": "ok", "transcript": text, "dialect": dialect, "dialectMethod": method,
             "asrLanguageTags": result["languageTags"]}
    if note:
        reply["note"] = note
    return reply


async def understand(encoded, language):
    raw = decode_audio(encoded)
    if isinstance(raw, dict):
        return raw
    selected = "mandarin" if language == "zh" else language
    result = await understand_question(data_uri(raw), selected)
    if result["status"] != "ok":
        return result
    detected = result["dialect"]
    is_hakka = selected == SHAOGUAN or detected == "hakka"
    matches_choice = selected in SPEAKABLE and detected == selected
    confirmed = result["clear"] and matches_choice
    note = ""
    if is_hakka:
        note = ("韶关客家话理解仍在试用。请先核对问题，目前默认文字回答。"
                if selected == SHAOGUAN else "可能是客家话。请先核对问题，目前默认文字回答。")
    elif not confirmed:
        note = "请确认听到的问题和回复语音。"
    return {"status": "ok", "transcript": result["question"], "dialect": detected if confirmed else "unknown",
            "detectedDialect": detected, "dialectMethod": "audio", "requiresReview": not confirmed,
            "textOnly": not confirmed, "note": note}


async def synthesize(text, dialect="mandarin", *, requester=tts_synthesize):
    if dialect not in SPEAKABLE:
        return {"status": "error", "kind": "voice", "message": "这种话暂时没有可用的朗读音色，可以阅读文字。",
                "http": 422, "dialect": dialect, "fallback": REGISTRY.by_id.get(dialect, {}).get("fallback", "mandarin")}
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= TTS_MAX_CHARS:
        return {"status": "error", "kind": "text", "message": f"每次可朗读 1 到 {TTS_MAX_CHARS} 字。", "http": 400}
    return await requester(text.strip(), dialect)


def capabilities(configured=None):
    """The same registry view the browser reads, plus runtime availability."""
    ready = bool(config()[1]) if configured is None else configured
    return {"available": ready, "maxSeconds": MAX_SECONDS, "sampleRate": 16000, "maxTextChars": TTS_MAX_CHARS,
            "selectable": list(SELECTABLE), "speakable": list(SPEAKABLE),
            "directQuestion": ready,
            "directOnlyLanguages": [{"id": SHAOGUAN, "label": "韶关客家话（试用）"}],
            "lexicon": {"status": LEXICON.status, "version": LEXICON.version, "entries": len(LEXICON.entries)},
            "problem": LEXICON.problem if LEXICON.status == "previous" else "", **REGISTRY.public()}
