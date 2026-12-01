import asyncio
import httpx
import pytest
import sources


@pytest.mark.parametrize("status,payload,expected", [
    (200,{"Code":0,"Data":{"Items":[]}},"empty"),
    (200,{"Code":0,"Data":{"Items":[{"ContentType":"Answer","Title":"Test answer","Url":"https://www.zhihu.com/question/1/answer/2?utm_source=test"}]}},"ok"),
    (403,{},"unavailable"),(429,{},"limited"),(200,{"Code":30001},"limited"),
    (200,{"Code":20001},"unavailable"),(503,{},"error"),(200,{"Data":{}},"error"),
])
def test_official_transport(monkeypatch,status,payload,expected):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET","unit-test-credential")
    client = httpx.AsyncClient
    def handle(req):
        assert str(req.url).startswith(sources.ENDPOINT+"?")
        assert req.url.params["Query"] == "惯性" and req.url.params["Count"] == "10"
        assert req.headers["Authorization"] == "Bearer unit-test-credential"
        assert req.headers["X-Request-Timestamp"].isdecimal()
        return httpx.Response(status,json=payload)
    monkeypatch.setattr(httpx,"AsyncClient",lambda **kw:client(transport=httpx.MockTransport(handle),**kw))
    result=asyncio.run(sources.official_search("惯性"))
    assert result["status"]==expected
    assert bool(result["sources"])==(expected=="ok")


def test_timeout_is_not_an_empty_result(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET","unit-test-credential")
    client = httpx.AsyncClient
    def timeout(req):
        raise httpx.ReadTimeout("timeout",request=req)
    monkeypatch.setattr(httpx,"AsyncClient",lambda **kw:client(transport=httpx.MockTransport(timeout),**kw))
    result=asyncio.run(sources.official_search("惯性"))
    assert result["status"]=="error" and not result["sources"]
