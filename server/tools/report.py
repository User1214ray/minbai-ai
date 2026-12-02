"""Print the coverage matrix and source ledger directly from the validated registry.

    cd server && .venv/Scripts/python tools/report.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from dialect_registry import REGISTRY

LABELS = {
    "lexicon": "词典覆盖", "asr": "ASR 转写", "dialectId": "音频方言识别",
    "spoken": "方言口语生成", "tts": "TTS 音色",
}
CN = {
    "verified": "已验证", "prototype": "原型", "pending": "待验证",
    "link-only": "仅引用", "not-available": "待接入", "unsupported": "不支持",
    "not-applicable": "不适用",
}
EN = {
    "verified": "verified", "prototype": "prototype", "pending": "pending",
    "link-only": "link only", "not-available": "not integrated", "unsupported": "unsupported",
    "not-applicable": "n/a",
}


def cell(dialect, stage, bilingual=False):
    detail = dialect["capabilities"][stage]
    status = CN[detail["status"]]
    if bilingual:
        status = f'{status} / {EN[detail["status"]]}'
    suffix = ""
    if stage == "asr" and detail.get("language"):
        suffix = f' `{detail["language"]}`'
    if stage == "tts" and detail.get("voice"):
        suffix = f' {detail["voice"]}'
    return f"{status}{suffix}"


def matrix(bilingual=False):
    header = ("| 地区变体 / Variety | " + " | ".join(LABELS.values()) + " | 回退 / Fallback |\n"
              "|---|---|---|---|---|---|---|")
    rows = [header]
    for dialect in REGISTRY.dialects:
        cells = [cell(dialect, stage, bilingual) for stage in LABELS]
        name = dialect["name"] + (f' / {dialect["nameEn"]}' if bilingual else "")
        rows.append(f'| {name} | ' + " | ".join(cells) + f' | {dialect["fallback"]} |')
    return "\n".join(rows)


def ledger():
    rows = ["| ID | 类型 | 机构 | 资源 / 模型 | 链接 | 版本 / 访问日期 | 覆盖 | 授权与再利用 | 状态 |",
            "|---|---|---|---|---|---|---|---|---|"]
    for source in REGISTRY.sources:
        link = f'[原文]({source["url"]})' if source["url"] else "无 / none"
        rows.append(f'| `{source["id"]}` | {source["kind"]} | {source["org"]} | {source["title"]} | {link} | '
                    f'{source["version"]} / {source["accessed"]} | {source["coverage"]} | '
                    f'{source["license"]}；{source["reuse"]} | {source["status"]} |')
    return "\n".join(rows)


if __name__ == "__main__":
    print(f"<!-- 自动生成 / generated from dialect_registry.json v{REGISTRY.version} -->")
    print("\n## 覆盖矩阵 / Coverage matrix\n")
    print(matrix(True))
    print("\n## 来源与授权台账 / Source and licence ledger\n")
    print(ledger())
