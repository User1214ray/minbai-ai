"""Bounded voice-command intents. Commands are data, never device operations."""
import re

MAX_COMMAND = 200
INTENTS = (
    (("举例", "例子"), "example"),
    (("详细", "深入", "更多"), "detail"),
    (("简单", "通俗", "不明白", "不懂", "听不懂"), "simpler"),
    (("原理", "为什么"), "principle"),
    (("术语", "名词"), "terms"),
    (("观点", "要点", "总结"), "points"),
    (("因果", "原因"), "cause"),
    (("一句", "简短"), "brief"),
    (("逐句", "拆开", "拆解"), "split"),
    (("解释", "读懂", "明白", "什么意思", "朗读"), "plain"),
)
ANALOGY = re.compile(r"用(?P<domain>[^，。,.!！?？\s]{1,60}?)(?:来解释|来类比|说明|讲解)")


def resolve(command, has_selection):
    if not isinstance(command, str) or not command.strip() or len(command) > MAX_COMMAND:
        return {"action": "clarify", "message": "请说一句不超过 200 字的指令，例如“解释这段话”。"}
    text = command.strip()
    domain = ""
    match = ANALOGY.search(text)
    if match:
        mode, domain = "analogy", match["domain"]
    else:
        mode = next((value for keys, value in INTENTS if any(key in text for key in keys)), None)
    if mode is None:
        return {"action": "clarify",
                "message": "可以说“解释这段话”“举个例子”“再讲详细一点”或“用烹饪来解释”。"}
    if not has_selection:
        return {"action": "ask_selection", "mode": mode,
                "message": "请先在原文中选中要理解的一段文字，再发指令。"}
    result = {"action": "answer", "mode": mode}
    if mode == "analogy":
        result["domain"] = domain
    return result
