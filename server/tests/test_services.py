import asyncio
import httpx
from fastapi.testclient import TestClient
from main import app
from sources import cached_search, filter_answers
from explanations import normalize


def test_validation_and_privacy(monkeypatch):
    monkeypatch.delenv("READER_AI_API_KEY", raising=False)
    client = TestClient(app)
    bad = client.post("/api/explain", json={"focus":"secret","context":"wrong","mode":"plain"})
    assert bad.status_code == 400 and "secret" not in bad.text
    assert bad.headers["cache-control"] == "no-store"
    assert client.post("/api/explain",content=b"x"*100000).status_code == 413
    valid = client.post("/api/explain",json={"focus":"abc","context":"abc","mode":"plain"})
    assert valid.status_code == 503
    assert client.post("/api/sources",json={"term":"12345678901"}).status_code == 400


def test_provider_cannot_present_an_unqualified_analogy():
    result = normalize({"plain":"解释","contextual":"原理","example":"应用","similarity":"看起来很像"}, "analogy")
    assert result["status"] == "error"
    result = normalize({"plain":"解释","contextual":"原理","example":"应用","reason":"关系不同"}, "analogy")
    assert result["reason"] and not result["similarity"]


def test_reading_voice_question_is_forwarded_and_bounded(monkeypatch):
    seen = []

    async def explain(data):
        seen.append(data)
        return {"status": "ok", "plain": "answer"}

    monkeypatch.setattr("main.explain", explain)
    client = TestClient(app)
    payload = {"focus":"cache","context":"a cache stores data","mode":"brief"}
    assert client.post("/api/explain", json={**payload,"question":"what is a cache?"}).status_code == 200
    assert seen == [{**payload,"domain":"","question":"what is a cache?"}]
    assert client.post("/api/explain", json={**payload,"question":"x"*301}).status_code == 400
    prior = [{"question":"why?","answer":"because"}]
    assert client.post("/api/explain", json={**payload,"question":"why again?","history":prior}).status_code == 200
    assert seen[-1]["history"] == prior
    assert client.post("/api/explain", json={**payload,"history":prior*5}).status_code == 400


def test_reading_speech_validates_input_and_normalizes_provider_audio(monkeypatch):
    import base64
    calls = []

    async def provider(path, payload):
        calls.append(payload)
        if path.endswith("completions"):
            return {"choices":[{"message":{"content":"你好"}}]}
        return {"output":{"audio":{"url":"http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/audio.wav"}}}

    monkeypatch.setattr("reading_audio.provider",provider)
    client = TestClient(app)
    path = "/api/v1/reading-speech/"
    assert client.post(path+"transcribe",json={"audio":"bad","language":"zh"}).status_code == 400
    assert not calls
    audio = base64.b64encode(b"RIFF0000WAVE"+bytes(44)).decode()
    result = client.post(path+"transcribe",json={"audio":audio,"language":"yue"}).json()
    assert result["transcript"] == "你好" and result["dialect"] == "yue" and result["dialectMethod"] == "selected"
    assert calls[-1]["asr_options"]["language"] == "yue"
    assert client.post(path+"synthesize",json={"text":"你好"}).json()["url"].startswith("https://")
    for dialect, voice in {"yue":"Rocky","sichuan":"Eric","hokkien":"Roy","wuu":"Jada"}.items():
        result = client.post(path+"synthesize",json={"text":"你好","dialect":dialect}).json()
        assert result["dialect"] == dialect and calls[-1]["input"]["voice"] == voice


def test_audio_dialect_detection_distinguishes_unknown_from_mandarin(monkeypatch):
    import base64

    async def provider(path, payload):
        if payload["stream"]:
            return {"text":"sichuan" if detected[0] else "uncertain"}
        return {"choices":[{"message":{"content":"利息如何计算","annotations":[{"language":"zh"}]}}]}

    detected = [True]
    monkeypatch.setattr("reading_audio.provider",provider)
    client = TestClient(app)
    payload = {"audio":base64.b64encode(b"RIFF0000WAVE"+bytes(44)).decode(),"language":"auto"}
    path = "/api/v1/reading-speech/transcribe"
    assert client.post(path,json=payload).json()["dialect"] == "sichuan"
    detected[0] = False
    assert client.post(path,json=payload).json()["dialect"] == "unknown"


def test_dialect_sources_are_from_reviewed_entries_not_model_output(monkeypatch):
    import explanations
    seen = []

    async def chat(system, data):
        seen.append(data)
        return {"plain":"解释","contextual":"上下文","example":"例子","spoken":"同你講下",
                "dialectSources":[{"url":"https://example.invalid/"}]}

    monkeypatch.setattr(explanations,"chat",chat)
    client = TestClient(app)
    payload = {"focus":"利息","context":"本金用于计算利息。","mode":"brief"}
    tagged = client.post("/api/explain",json={**payload,"question":"利息係乜嘢？","voiceDialect":"auto"}).json()
    assert seen[-1]["dialect_hints"][0]["gloss"] == "什么"
    assert tagged["dialectSources"][0]["publisher"] == "粤典"
    assert tagged["dialectSources"][0]["url"].startswith("https://words.hk/zidin/")
    assert tagged["plain"] == "解释" and tagged["spoken"] == "同你講下" and tagged["voiceDialect"] == "yue"
    untagged = client.post("/api/explain",json={**payload,"question":"利息是什么？"}).json()
    assert "dialectSources" not in untagged
    assert "spoken" not in untagged
    assert "dialect_hints" not in seen[-1]


def test_source_grounding():
    item = {"ContentType":"Answer","Title":"Contract fixture","Url":"https://www.zhihu.com/answer/123?utm_source=test"}
    assert filter_answers([item,dict(item,Url="https://example.org/answer/123"),item]) == [{"title":item["Title"],"url":item["Url"]}]


def test_duplicate_requests_share_success():
    async def check():
        calls = []
        async def lookup(term):
            calls.append(term)
            await asyncio.sleep(0)
            return {"status":"empty","sources":[]}
        await asyncio.gather(*(cached_search("unit test",lookup) for _ in range(3)))
        await cached_search("unit test",lookup)
        assert calls == ["unit test"]
    asyncio.run(check())
