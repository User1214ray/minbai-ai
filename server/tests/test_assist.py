import base64
from fastapi.testclient import TestClient
import main
from commands import resolve
from media import decode_image, normalize_screen

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0"*64).decode()


def test_command_intents_respect_selection_and_domain():
    assert resolve("解释这段话", False)["action"] == "ask_selection"
    assert resolve("举个例子", True)["mode"] == "example"
    assert resolve("还不明白，再简单一点", True)["mode"] == "simpler"
    analogy = resolve("用烹饪来解释这段话", True)
    assert analogy["action"] == "answer" and analogy["mode"] == "analogy" and analogy["domain"] == "烹饪"
    assert resolve("今天天气不错", True)["action"] == "clarify"
    assert resolve("字"*201, True)["action"] == "clarify"


def test_image_decoding_checks_signature_and_size():
    assert decode_image("data:image/png;base64,"+PNG) == ""
    assert decode_image("data:image/jpeg;base64,"+PNG) != ""
    assert decode_image("data:image/png;base64,@@") != ""
    assert decode_image(123) != ""
    assert decode_image("data:image/png;base64,"+base64.b64encode(b"tiny").decode()) != ""


def test_screen_answer_requires_grounded_fields():
    ok = normalize_screen({"plain":"回答","contextual":"依据","example":"","transcript":"原文","uncertainty":""})
    assert ok["status"] == "ok"
    assert normalize_screen({"plain":"只有回答","contextual":""})["status"] == "ok"
    assert normalize_screen({"plain":"","contextual":"依据"})["status"] == "error"
    assert normalize_screen({"plain":"回答","contextual":"依据","transcript":"字"*1501})["transcript"] == "字"*1500


def test_command_endpoint_validates_and_reuses_explanation(monkeypatch):
    calls = []
    async def fake(data):
        calls.append(data)
        return {"status":"ok","plain":"说明","contextual":"解释","example":"例子"}
    monkeypatch.setattr(main,"explain",fake)
    client = TestClient(main.app)
    missing = client.post("/api/v1/commands",json={"command":"解释这段话","focus":"","context":""})
    assert missing.json()["action"] == "ask_selection" and calls == []
    ok = client.post("/api/v1/commands",json={"command":"举个例子","focus":"缓存","context":"缓存很重要"})
    body = ok.json()
    assert body["action"] == "answer" and body["plain"] == "说明"
    assert calls == [{"focus":"缓存","context":"缓存很重要","mode":"example","domain":""}]
    assert client.post("/api/v1/commands",json={"command":"解释","focus":"秘密","context":"不包含"}).status_code == 400
    assert client.post("/api/v1/commands",json={"command":"解释","focus":"","context":"","audio":"x"}).status_code == 400


def test_screen_endpoint_bounds_input_and_reports_configuration(monkeypatch):
    monkeypatch.setenv("READER_AI_API_KEY", "unit-test-only")
    monkeypatch.setenv("READER_AI_MODEL", "unit-test-model")
    monkeypatch.delenv("READER_VISION_MODEL",raising=False)
    client = TestClient(main.app)
    assert client.get("/api/v1/capabilities").json()["screen"] is False
    payload = {"image":"data:image/png;base64,"+PNG,"question":"这张图在讲什么？"}
    unavailable = client.post("/api/v1/screen/interpret",json=payload)
    assert unavailable.status_code == 503
    assert client.post("/api/v1/screen/interpret",json=dict(payload,image="data:text/html;base64,WA==")).status_code == 400
    assert client.post("/api/v1/screen/interpret",json=dict(payload,question="")).status_code == 400
    async def fake(image,question):
        return {"status":"ok","plain":"回答","contextual":"依据","example":"","transcript":"","uncertainty":""}
    monkeypatch.setattr(main,"interpret_screen",fake)
    monkeypatch.setenv("READER_VISION_MODEL","qwen-vl-plus")
    assert client.get("/api/v1/capabilities").json()["screen"] is True
    assert client.post("/api/v1/screen/interpret",json=payload).json()["plain"] == "回答"
