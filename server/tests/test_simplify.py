from fastapi.testclient import TestClient
import main
from simplification import MAX_CHARS, simplify, validate_simplification


def test_paragraph_alignment_and_fallback():
    text = "第一段。\n\n第二段。\n\n第三段。"
    value = {"paragraphs":[{"index":1,"text":"一段。"},{"index":3,"text":"三段。"}]}
    result = validate_simplification(value, text)
    assert [item["text"] for item in result] == ["一段。","第二段。","三段。"]
    assert validate_simplification({"paragraphs":"x"}, text) is None
    assert validate_simplification({}, text) is None
    long = "第二段" * 300
    capped = validate_simplification({"paragraphs":[{"index":2,"text":long}]}, text)
    assert capped[1]["text"] == "第二段。"


def test_facts_and_restrictions_fall_back_to_the_original():
    text = "票价20元，仅会员适用。\n儿童不得单独进入。\n路程5千米。"
    value = {"paragraphs":[
        {"index":1,"text":"票价99元，人人都可买。"},
        {"index":2,"text":"儿童可以单独进入。"},
        {"index":3,"text":"路有5米。"},
    ]}
    result = validate_simplification(value,text)
    assert [item["text"] for item in result] == text.splitlines()
    assert all(item["fallback"] for item in result)
    okay = validate_simplification({"paragraphs":[{"index":1,"text":"车票要20元，仅会员适用。"}]},text)
    assert not okay[0]["fallback"] and okay[0]["text"] == "车票要20元，仅会员适用。"
    duplicated = validate_simplification({"paragraphs":[{"index":1,"text":"甲。"},{"index":1,"text":"乙。"}]},"原句。")
    assert duplicated[0]["fallback"]


def test_simplify_reports_model_and_shape(monkeypatch):
    async def fail(system, data):
        return {"status":"error","message":"在线模型尚未配置。","http":503}
    import asyncio
    result = asyncio.run(simplify("第一段。", fail))
    assert result["status"] == "error"
    async def ok(system, data):
        return {"status":"ok","paragraphs":[{"index":1,"text":"白话第一段。"}]}
    result = asyncio.run(simplify("第一段。", ok))
    assert result["status"] == "ok" and result["rewritten"] == 1


def test_simplify_endpoint_bounds_and_contract(monkeypatch):
    calls = []
    async def fake(text, call):
        calls.append(text)
        return {"status":"ok","paragraphs":[{"index":1,"text":"简化段。"}],"rewritten":1,"source_paragraphs":1}
    monkeypatch.setattr(main, "simplify", fake)
    client = TestClient(main.app)
    ok = client.post("/api/simplify", json={"text":"第一段。\n\n第二段。"})
    body = ok.json()
    assert body["status"] == "ok" and body["paragraphs"][0]["text"] == "简化段。"
    assert calls == ["第一段。\n\n第二段。"]
    assert client.post("/api/simplify", json={"text":"字"*(MAX_CHARS+1)}).status_code == 400
    assert client.post("/api/simplify", json={"text":"第一段。","extra":1}).status_code == 400
