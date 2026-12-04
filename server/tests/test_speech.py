import base64
import copy
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
import speech_transport
from dialect_registry import REGISTRY, RegistryError, validate_registry
from dialect_lexicon import Lexicon, validate_lexicon
import explanations
import import_lexicon
import speech_asr
import speech_dialect_id
import speech_tts
from wav_check import validate_wav, wav_bytes

client = TestClient(main.app)


@pytest.fixture(autouse=True)
def fresh_rate_windows():
    main.windows.clear()
    main.speech_windows.clear()
    main.media_windows.clear()
AUDIO = base64.b64encode(wav_bytes(1.5)).decode()
FAKE = base64.b64encode(b"RIFF0000WAVE" + bytes(44)).decode()
ASR_OK = {"choices": [{"message": {"content": "利息係乜嘢"}}]}
TTS_OK = {"output": {"audio": {"url": "http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.wav"}}}


def oversized_data_chunk():
    import struct
    raw = bytearray(wav_bytes(1))
    struct.pack_into("<I", raw, 40, len(raw) - 44 + 8)
    return bytes(raw)


def asr(monkeypatch, body=None, tags=()):
    body = body or ASR_OK
    seen = []

    async def fake(path, payload, **options):
        seen.append(payload)
        if "asr_options" in payload:
            message = copy.deepcopy(body)
            message["choices"][0]["message"]["annotations"] = [{"language": tag} for tag in tags]
            return message
        return TTS_OK
    monkeypatch.setattr(speech_asr, "speech_request", fake)
    monkeypatch.setattr(speech_tts, "speech_request", fake)
    return seen


def dialect_model(monkeypatch, answer):
    async def fake(path, payload, **options):
        return {"text": answer} if isinstance(answer, str) else answer
    monkeypatch.setattr(speech_dialect_id, "speech_stream", fake)


# ---------- registry, ledger and lexicon ----------

def test_registry_is_valid_and_publishes_the_same_view_to_the_browser():
    ids = [dialect["id"] for dialect in REGISTRY.dialects]
    assert ids[:5] == ["mandarin", "yue", "sichuan", "hokkien", "wuu"] and len(ids) == 9
    assert REGISTRY.resolve("广东话") == "yue" and REGISTRY.resolve("Cantonese") == "yue"
    assert REGISTRY.resolve("上海话") == "wuu" and REGISTRY.resolve("klingon") is None
    speech = client.get("/api/v1/capabilities").json()["speech"]
    assert speech["version"] == REGISTRY.version and len(speech["dialects"]) == 9
    assert speech["selectable"] == ["mandarin", "yue", "sichuan", "hokkien", "wuu", "beijing", "shaanxi", "nanjing", "tianjin"]
    assert speech["speakable"] == speech["selectable"]
    beijing = next(item for item in speech["dialects"] if item["id"] == "beijing")
    assert beijing["capabilities"]["tts"]["status"] == "pending" and beijing["voice"] == "Dylan"
    assert beijing["capabilities"]["dialectId"]["status"] == "pending"
    assert "note" not in beijing["capabilities"]["tts"] and "audioHosts" not in speech["providers"]["tts"]


@pytest.mark.parametrize("mutate, message", [
    (lambda r: r["dialects"].append(copy.deepcopy(r["dialects"][1])), "ID 重复"),
    (lambda r: r["dialects"][1].update(fallback="klingon"), "fallback"),
    (lambda r: r["dialects"][2]["aliases"].append("广东话"), "别名重复"),
    (lambda r: r["dialects"][2]["capabilities"]["tts"].update(voice="Rocky"), "音色缺失或重复"),
    (lambda r: r["dialects"][2]["capabilities"].pop("spoken"), "五个阶段"),
    (lambda r: r["dialects"][2]["capabilities"]["lexicon"].update(status="pending"), "不能标为 pending"),
    (lambda r: r["dialects"][1]["capabilities"]["asr"].pop("language"), "缺少 language"),
    (lambda r: r["providers"]["tts"].update(audioHosts=["("]), "正则"),
])
def test_invalid_registry_is_rejected(mutate, message):
    raw = copy.deepcopy(REGISTRY.raw)
    mutate(raw)
    with pytest.raises(RegistryError, match=message):
        validate_registry(raw)


def test_provider_must_reference_a_ledger_entry(tmp_path):
    data = _ledger_with(tmp_path, json.dumps(GOOD))
    raw = copy.deepcopy(REGISTRY.raw)
    raw["providers"]["asr"]["sourceId"] = "unknown-source"
    (data / "dialect_registry.json").write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(RegistryError, match="未登记的来源"):
        type(REGISTRY)(data)
    raw = copy.deepcopy(REGISTRY.raw)
    raw["dialects"][1]["capabilities"]["lexicon"]["sourceIds"] = ["nope"]
    (data / "dialect_registry.json").write_text(json.dumps(raw), encoding="utf-8")
    with pytest.raises(RegistryError, match="未登记的来源"):
        type(REGISTRY)(data)


def _ledger_with(tmp_path, current, previous=None):
    data = tmp_path / "data"
    data.mkdir(parents=True, exist_ok=True)
    (data / "dialect_registry.json").write_text(json.dumps(REGISTRY.raw), encoding="utf-8")
    source = Path(__file__).resolve().parents[1] / "data" / "speech_sources.json"
    (data / "speech_sources.json").write_text(source.read_text(encoding="utf-8"), encoding="utf-8")
    (data / "dialect_lexicon.json").write_text(current, encoding="utf-8")
    if previous is not None:
        (data / "dialect_lexicon.prev.json").write_text(previous, encoding="utf-8")
    return data


GOOD = {"version": "1.0.0", "entries": [
    {"id": "yue-a", "forms": ["乜嘢"], "dialect": "yue", "gloss": "什么", "sourceId": "words.hk", "url": "https://words.hk/x"}]}
BAD = {"version": "1.1.0", "entries": GOOD["entries"] + [
    {"id": "yue-b", "forms": ["乜嘢"], "dialect": "yue", "gloss": "什么", "sourceId": "words.hk", "url": "https://words.hk/x"}]}


def test_lexicon_keeps_the_previous_valid_data_when_the_current_file_is_broken(tmp_path):
    broken = Lexicon(_ledger_with(tmp_path / "a", "{not json", json.dumps(GOOD)))
    assert broken.status == "previous" and broken.version == "1.0.0" and broken.entries
    hopeless = Lexicon(_ledger_with(tmp_path / "b", "{not json"))
    assert hopeless.status == "empty" and hopeless.entries == []
    current = Lexicon(_ledger_with(tmp_path / "c", json.dumps(GOOD), json.dumps(GOOD)))
    assert current.status == "current"


@pytest.mark.parametrize("entry, message", [
    ({"id": "x-1", "forms": ["x"], "dialect": "klingon", "gloss": "a", "sourceId": "words.hk", "url": "https://a.b/"}, "已登记的方言"),
    ({"id": "x-2", "forms": ["x"], "dialect": "yue", "gloss": "a", "sourceId": "nope", "url": "https://a.b/"}, "未登记的来源"),
    ({"id": "x-3", "forms": ["x"], "dialect": "yue", "gloss": "a", "sourceId": "words.hk", "url": "http://a.b/"}, "https"),
    ({"id": "x-4", "forms": ["x"], "dialect": "yue", "gloss": "", "sourceId": "words.hk", "url": "https://a.b/"}, "gloss"),
    ({"forms": ["x"], "dialect": "yue", "gloss": "a", "sourceId": "words.hk", "url": "https://a.b/"}, "ID 无效"),
])
def test_invalid_lexicon_records_name_the_field(entry, message):
    with pytest.raises(RegistryError, match=message):
        validate_lexicon({**GOOD, "entries": [entry]})


def test_import_is_repeatable_and_never_breaks_the_last_good_file(tmp_path, monkeypatch, capsys):
    data = _ledger_with(tmp_path, json.dumps(GOOD))
    monkeypatch.setattr(import_lexicon, "LEXICON_FILE", data / "dialect_lexicon.json")
    monkeypatch.setattr(import_lexicon, "PREVIOUS_FILE", data / "dialect_lexicon.prev.json")
    candidate = tmp_path / "new.json"
    candidate.write_text(json.dumps({"version": "1.2.0", "entries": GOOD["entries"] + [
        {"id": "hokkien-d", "forms": ["按怎"], "dialect": "hokkien", "gloss": "怎么", "sourceId": "sutian.moe.edu.tw", "url": "https://sutian.moe.edu.tw/x"}]}),
        encoding="utf-8")
    assert import_lexicon.main([str(candidate), "--check"]) == 0
    assert json.loads((data / "dialect_lexicon.json").read_text(encoding="utf-8"))["version"] == "1.0.0"
    assert import_lexicon.main([str(candidate)]) == 0
    assert json.loads((data / "dialect_lexicon.json").read_text(encoding="utf-8"))["version"] == "1.2.0"
    assert json.loads((data / "dialect_lexicon.prev.json").read_text(encoding="utf-8"))["version"] == "1.0.0"
    before = (data / "dialect_lexicon.json").read_bytes()
    candidate.write_text(json.dumps(BAD), encoding="utf-8")
    assert import_lexicon.main([str(candidate)]) == 1
    assert "词条重复" in capsys.readouterr().err and (data / "dialect_lexicon.json").read_bytes() == before
    candidate.write_text(json.dumps({**GOOD, "version": "0.9.0"}), encoding="utf-8")
    assert import_lexicon.main([str(candidate)]) == 1
    assert "必须高于" in capsys.readouterr().err and (data / "dialect_lexicon.json").read_bytes() == before


# ---------- WAV validation and transcription ----------

@pytest.mark.parametrize("raw, message", [
    (b"", "太短"), (b"RIFF0000WAVE" + bytes(44), "长度不一致"), (wav_bytes(12.5), "最长 12 秒"),
    (wav_bytes(0.1), "太短"), (wav_bytes(1, rate=48000), "16 kHz"), (wav_bytes(1, channels=2), "单声道"),
    (wav_bytes(1, bits=8), "16 位"), (wav_bytes(1, audio_format=3), "PCM"), (b"OggS" + bytes(400), "WAV"),
    (wav_bytes(1) + b"x", "长度不一致"), (oversized_data_chunk(), "不完整"),
])
def test_invalid_wav_is_rejected_before_any_provider_call(raw, message, monkeypatch):
    calls = asr(monkeypatch)
    result = client.post("/api/v1/reading-speech/transcribe", json={"audio": base64.b64encode(raw).decode(), "language": "auto"})
    assert result.status_code == 400 and message in result.json()["message"] and not calls


def test_transcribe_endpoint_validates_shape_and_language(monkeypatch):
    asr(monkeypatch)
    path = "/api/v1/reading-speech/transcribe"
    assert client.post(path, json={"audio": FAKE, "language": "klingon"}).status_code == 400
    assert client.post(path, json={"audio": 12, "language": "auto"}).status_code == 400
    assert client.post(path, json={"audio": "!!!!", "language": "auto"}).status_code == 400
    assert client.post("/api/v1/reading-speech/unknown", json={}).status_code == 404


def test_manual_dialect_choice_wins_and_skips_the_audio_model(monkeypatch):
    calls = asr(monkeypatch, tags=["zh"])
    dialect_model(monkeypatch, AssertionError("audio model must not run"))
    path = "/api/v1/reading-speech/transcribe"
    for language, expected in (("yue", "yue"), ("sichuan", "sichuan"), ("hokkien", "hokkien"), ("wuu", "wuu")):
        result = client.post(path, json={"audio": AUDIO, "language": language}).json()
        assert result["dialect"] == expected and result["dialectMethod"] == "selected"
        assert result["transcript"] == "利息係乜嘢" and "note" not in result
    assert calls[-1]["asr_options"]["language"] == "zh" and calls[0]["asr_options"]["language"] == "yue"
    assert calls[0]["model"] == "qwen3-asr-flash"
    assert client.post(path, json={"audio": AUDIO, "language": "klingon"}).status_code == 400


def test_direct_question_sends_wav_and_never_reuses_a_dialect(monkeypatch):
    transcription_calls = asr(monkeypatch)
    payloads = []
    answers = iter([
        {"question": "利息是什么意思？", "dialect": "yue", "clear": True},
        {"question": "那本金呢？", "dialect": "yue", "clear": True},
        {"question": "本金是什么？", "dialect": "hakka", "clear": False},
    ])

    async def fake(path, payload, **options):
        payloads.append(payload)
        return {"text": json.dumps(next(answers), ensure_ascii=False)}

    monkeypatch.setattr(speech_dialect_id, "speech_stream", fake)
    path = "/api/v1/reading-speech/understand"
    first = client.post(path, json={"audio": AUDIO, "language": "yue"})
    assert first.status_code == 200
    assert first.json()["transcript"] == "利息是什么意思？"
    assert first.json()["dialect"] == "yue" and not first.json()["requiresReview"]
    second = client.post(path, json={"audio": AUDIO, "language": "hakka-shaoguan"}).json()
    assert second["requiresReview"] and second["dialect"] == "unknown"
    assert second["textOnly"] and "韶关" in second["note"]
    third = client.post(path, json={"audio": AUDIO, "language": "auto"}).json()
    assert third["requiresReview"] and third["textOnly"] and third["detectedDialect"] == "hakka"
    assert payloads[0]["messages"][0]["content"][0]["input_audio"]["data"] == "data:audio/wav;base64," + AUDIO
    assert "韶关" in payloads[1]["messages"][0]["content"][1]["text"]
    assert "韶关" not in payloads[2]["messages"][0]["content"][1]["text"]
    assert client.post(path, json={"audio": FAKE, "language": "auto"}).status_code == 400
    assert client.post(path, json={"audio": AUDIO, "language": "klingon"}).status_code == 400
    assert len(payloads) == 3
    assert not transcription_calls


@pytest.mark.parametrize("language, detected, clear, dialect, review", [
    ("auto", "mandarin", True, "unknown", True),
    ("mandarin", "mandarin", True, "mandarin", False),
    ("auto", "yue", True, "unknown", True),
    ("yue", "yue", False, "unknown", True),
    ("yue", "mandarin", True, "unknown", True),
    ("auto", "unsupported", True, "unknown", True),
])
def test_direct_question_requires_review_without_a_reliable_match(monkeypatch, language, detected, clear, dialect, review):
    answer = {"question": "利息是什么意思？", "dialect": detected, "clear": clear}
    dialect_model(monkeypatch, "```json\n" + json.dumps(answer) + "\n```")
    result = client.post("/api/v1/reading-speech/understand", json={"audio": AUDIO, "language": language}).json()
    assert result["dialect"] == dialect and result["requiresReview"] is review


@pytest.mark.parametrize("provider, http", [
    ({"text": "not-json"}, 502),
    ({"text": '{"question":"","dialect":"unknown","clear":false}'}, 422),
    ({"text": '{"question":"Test","dialect":"mandarin","clear":"true"}'}, 502),
    (speech_transport.failure("timeout"), 504),
])
def test_direct_question_returns_actionable_errors(monkeypatch, provider, http):
    dialect_model(monkeypatch, provider)
    result = client.post("/api/v1/reading-speech/understand", json={"audio": AUDIO, "language": "auto"})
    assert result.status_code == http and result.json()["message"]


def test_automatic_detection_uses_tag_then_audio_then_words_then_abstains(monkeypatch):
    path = "/api/v1/reading-speech/transcribe"
    payload = {"audio": AUDIO, "language": "auto"}
    asr(monkeypatch, tags=["yue"])
    assert client.post(path, json=payload).json()["dialectMethod"] == "asr"
    asr(monkeypatch, tags=["zh", "yue"])
    mixed = client.post(path, json=payload).json()
    assert mixed["dialect"] == "unknown" and mixed["dialectMethod"] == "mixed" and "不止一种话" in mixed["note"]
    asr(monkeypatch, tags=["zh"])
    dialect_model(monkeypatch, "sichuan")
    assert client.post(path, json=payload).json()["dialectMethod"] == "audio"
    dialect_model(monkeypatch, "unknown")
    lexicon = client.post(path, json=payload).json()
    assert lexicon["dialect"] == "yue" and lexicon["dialectMethod"] == "lexicon" and "推测" in lexicon["note"]
    asr(monkeypatch, {"choices": [{"message": {"content": "今天天气如何"}}]})
    unknown = client.post(path, json=payload).json()
    assert unknown["dialect"] == "unknown" and unknown["dialectMethod"] == "unknown" and unknown["note"]


@pytest.mark.parametrize("answer, expected", [("wuu", "wuu"), ("WUU。", "wuu"), ("可能是粤语", "unknown"),
                                              ("klingon", "unknown"), ("", "unknown"), ({"status": "error"}, "unknown")])
def test_dialect_model_output_outside_the_registered_labels_abstains(monkeypatch, answer, expected):
    dialect_model(monkeypatch, answer)
    assert speech_dialect_id.parse_label(answer) == expected


def test_provider_failures_are_typed_and_actionable(monkeypatch):
    async def failing(path, payload, **options):
        return speech_transport.failure("auth", detail="http-401")
    monkeypatch.setattr(speech_asr, "speech_request", failing)
    monkeypatch.setattr(speech_tts, "speech_request", failing)
    transcribe = client.post("/api/v1/reading-speech/transcribe", json={"audio": AUDIO, "language": "auto"}).json()
    assert transcribe["kind"] == "auth" and "管理员" in transcribe["message"] and "sk-" not in json.dumps(transcribe)
    tts = client.post("/api/v1/reading-speech/synthesize", json={"text": "你好"}).json()
    assert tts["kind"] == "auth"


def test_transport_classifies_timeout_network_and_rejects_unlisted_hosts(monkeypatch):
    import httpx
    import speech_transport
    monkeypatch.setenv("READER_SPEECH_BASE_URL", "https://dashscope.aliyuncs.com/compatible-mode/v1")
    monkeypatch.setenv("READER_SPEECH_API_KEY", "test-key")

    class TimingOut(httpx.AsyncClient):
        def stream(self, *args, **kwargs):
            raise httpx.ReadTimeout("slow")
    monkeypatch.setattr(speech_transport, "httpx", type("H", (), {"AsyncClient": TimingOut, "Timeout": httpx.Timeout,
                                                                   "HTTPError": httpx.HTTPError, "TimeoutException": httpx.TimeoutException}))
    result = speech_transport.asyncio.run(speech_transport.speech_request("/x", {}))
    assert result["kind"] == "timeout" and result["http"] == 504
    for host in ("https://evil.example.com", "http://dashscope.aliyuncs.com", "https://dashscope.aliyuncs.com.evil.com",
                 "https://dashscope.aliyuncs.com@evil.com", "https://dashscope.aliyuncs.com:8443"):
        monkeypatch.setenv("READER_SPEECH_BASE_URL", host + "/v1")
        assert speech_transport.config() == ("", "")
    monkeypatch.setenv("READER_SPEECH_BASE_URL", "https://ws-1.cn-beijing.maas.aliyuncs.com/compatible-mode/v1")
    assert speech_transport.config()[0].endswith(".maas.aliyuncs.com")


def test_empty_transcript_is_a_retryable_message(monkeypatch):
    asr(monkeypatch, {"choices": [{"message": {"content": "  "}}]})
    result = client.post("/api/v1/reading-speech/transcribe", json={"audio": AUDIO, "language": "zh"}).json()
    assert result["status"] == "error" and "没有听清" in result["message"]


# ---------- synthesis and audio host whitelist ----------

def test_synthesis_uses_registered_voices_and_rejects_unlisted_audio_hosts(monkeypatch):
    seen = asr(monkeypatch)
    voices = {"mandarin": "Cherry", "yue": "Rocky", "sichuan": "Eric", "hokkien": "Roy", "wuu": "Jada"}
    for dialect, voice in voices.items():
        result = client.post("/api/v1/reading-speech/synthesize", json={"text": "你好", "dialect": dialect}).json()
        assert result["url"].startswith("https://dashscope-result-") and result["voice"] == voice
        assert seen[-1]["input"] == {"text": "你好", "voice": voice, "language_type": "Chinese"}
        assert seen[-1]["model"] == "qwen3-tts-flash"
    path = "/api/v1/reading-speech/synthesize"
    assert client.post(path, json={"text": "你好", "dialect": "klingon"}).status_code == 400
    assert client.post(path, json={"text": "字" * 601}).status_code == 400
    assert client.post(path, json={"text": "   "}).status_code == 400
    for url in ("https://evil.example.com/a.wav", "http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com.evil.com/a.wav",
                "http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com@evil.com/a.wav", "javascript:alert(1)"):
        assert speech_tts.approved_audio_url(url) == ""
    assert speech_tts.approved_audio_url("http://dashscope-result-sh.oss-cn-shanghai.aliyuncs.com/1.wav") == \
        "https://dashscope-result-sh.oss-cn-shanghai.aliyuncs.com/1.wav"


def test_newly_imported_dialects_use_their_registered_voices(monkeypatch):
    main.speech_windows.clear()
    seen = asr(monkeypatch)
    voices = {"beijing": "Dylan", "shaanxi": "Marcus", "nanjing": "Li", "tianjin": "Peter"}
    for dialect, voice in voices.items():
        result = client.post("/api/v1/reading-speech/synthesize",
                             json={"text": "你好", "dialect": dialect}).json()
        assert result["voice"] == voice and seen[-1]["input"]["voice"] == voice


def test_audio_download_checks_every_redirect_hop(monkeypatch):
    class Response:
        def __init__(self, status, headers=None, chunks=(b"abc",)):
            self.status_code, self.headers, self.chunks, self.is_success = status, headers or {}, chunks, status == 200
        @property
        def is_redirect(self):
            return self.status_code in (301, 302, 303, 307, 308)
        async def aiter_bytes(self):
            for chunk in self.chunks:
                yield chunk
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            return False

    class Client:
        def __init__(self, hops, visited):
            self.hops, self.visited = hops, visited
        def stream(self, method, url):
            self.visited.append(url)
            return self.hops.pop(0)
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            return False

    ok = "https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.wav"
    visited = []
    client_ = Client([Response(302, {"location": ok}), Response(200)], visited)
    good = speech_transport_run(speech_tts.fetch_audio("http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/a.wav", fetcher=client_))
    assert good["status"] == "ok" and good["bytes"] == b"abc" and visited == [ok, ok]
    visited = []
    client_ = Client([Response(302, {"location": "https://evil.example.com/a.wav"})], visited)
    bad = speech_transport_run(speech_tts.fetch_audio(ok, fetcher=client_))
    assert bad["status"] == "error" and bad["kind"] == "rejected" and visited == [ok]
    assert speech_transport_run(speech_tts.fetch_audio("https://evil.example.com/x", fetcher=Client([], visited)))["kind"] == "rejected"


def speech_transport_run(coroutine):
    import asyncio
    return asyncio.run(coroutine)


# ---------- explanations keep the written answer and the spoken script consistent ----------

def test_explanation_returns_spoken_script_only_when_key_facts_survive(monkeypatch):
    seen = []

    async def chat(system, data):
        seen.append((system, data))
        return {"plain": "利息是本金的 3%，按年计算。", "contextual": "本金越多利息越多。", "example": "100 元一年 3 元。",
                "spoken": spoken[0], "dialectSources": [{"url": "https://example.invalid/"}]}
    monkeypatch.setattr(explanations, "chat", chat)
    payload = {"focus": "利息", "context": "本金用于计算利息。", "mode": "brief"}
    spoken = ["利息係本金嘅 3%，按年計。"]
    tagged = client.post("/api/explain", json={**payload, "question": "利息係乜嘢？", "voiceDialect": "auto"}).json()
    assert seen[-1][1]["dialect_hints"][0]["gloss"] == "什么" and "spoken" in seen[-1][0]
    assert tagged["dialectSources"][0]["publisher"].startswith("粤典") and tagged["dialectSources"][0]["url"].startswith("https://words.hk/")
    assert tagged["plain"] == "利息是本金的 3%，按年计算。" and tagged["spoken"].startswith("利息係") and tagged["voiceDialect"] == "yue"
    assert "像跟熟人说话一样自然、有温度" in seen[-1][0]
    spoken[0] = "利息係本金嘅 5%，按年計。"
    changed = client.post("/api/explain", json={**payload, "question": "利息係乜嘢？", "voiceDialect": "yue"}).json()
    assert "spoken" not in changed and changed["spokenCheck"] == "failed" and changed["plain"] == "利息是本金的 3%，按年计算。"
    spoken[0] = ""
    missing = client.post("/api/explain", json={**payload, "question": "利息係乜嘢？", "voiceDialect": "yue"}).json()
    assert "spoken" not in missing and missing["spokenCheck"] == "missing"
    untagged = client.post("/api/explain", json={**payload, "question": "利息是什么？"}).json()
    assert "dialectSources" not in untagged and "spoken" not in untagged and "dialect_hints" not in seen[-1][1]
    mandarin = client.post("/api/explain", json={**payload, "question": "利息是什么？", "voiceDialect": "unknown"}).json()
    assert mandarin["voiceDialect"] == "mandarin" and "spoken" not in mandarin
    client.post("/api/explain", json={**payload, "question": "利息是什么？", "voiceDialect": "beijing"})
    assert "增加独立 JSON 字段 spoken" in seen[-1][0] and "北京话" in seen[-1][0]
    assert "像跟熟人说话一样自然、有温度" in seen[-1][0]
    assert client.post("/api/explain", json={**payload, "question": "利息是什么？", "voiceDialect": "klingon"}).status_code == 400


def test_spoken_accepts_equivalent_chinese_numerals():
    assert explanations.numbers_in("拿到三百元")[0] == ["300"]
    assert explanations.spoken_keeps_facts("你一年能拿到300元利息。", "你一年就收得到三百蚊利息啦！")
    assert not explanations.spoken_keeps_facts("你一年能拿到300元利息。", "你一年就收得到五百蚊利息啦！")


def test_mandarin_also_gets_a_warm_spoken_script(monkeypatch):
    seen = []

    async def chat(system, data):
        seen.append(system)
        return {"plain": "利息是本金的 3%，按年计算。", "contextual": "本金越多利息越多。", "example": "100 元一年 3 元。",
                "spoken": "利息就是本金的 3%，一年算下来大概三块钱，听着就明白了。"}

    monkeypatch.setattr(explanations, "chat", chat)
    payload = {"focus": "利息", "context": "本金用于计算利息。", "mode": "brief",
               "question": "利息是什么？", "voiceDialect": "mandarin"}
    result = client.post("/api/explain", json=payload).json()
    assert result["voiceDialect"] == "mandarin" and result["spoken"].startswith("利息就是")
    assert "像跟熟人说话一样自然、有温度" in seen[-1] and "普通话" in seen[-1]
