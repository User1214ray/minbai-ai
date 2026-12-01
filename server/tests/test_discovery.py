import asyncio
from discovery import discover, validate_cards


def test_cards_reference_the_declared_paragraph_and_are_distinct():
    item = {"term": "熵", "plain": "说明", "contextual": "本段含义", "example": "例子", "paragraph": 1}
    text = "熵用于描述不确定性。\n\n另一段。"
    result = validate_cards([item, item, dict(item, paragraph=2), dict(item, term="错误")], text)
    assert result == [item]


def test_provider_failure_does_not_become_generated_content():
    async def unavailable(system, payload):
        return {"status": "error", "message": "unavailable"}
    result = asyncio.run(discover("用于阅读的测试文字。", unavailable))
    assert result == {"status": "error", "message": "unavailable"}
