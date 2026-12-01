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
