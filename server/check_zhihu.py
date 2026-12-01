"""知乎官方检索的自检脚本。

用途：把开发者凭据填进 server/.env 之后，用一条命令确认「能不能真的查到知乎回答」，
不用打开网页、也不用在界面里盲试。

    cd server
    ./.venv/Scripts/python.exe check_zhihu.py            # 默认查一个中性词
    ./.venv/Scripts/python.exe check_zhihu.py 如何高效阅读  # 指定查询词

脚本只读本地 .env，不写任何文件；输出里凭据始终是打码的。
"""

import asyncio
import os
import sys
from pathlib import Path

import httpx

import sources

ENV_FILE = Path(__file__).resolve().parent / ".env"
DEFAULT_TERM = "如何高效阅读"
TIMEOUT = 10

CODE_HINTS = {
    0: "正常",
    20001: "鉴权失败：凭据不正确、已过期，或不是知乎开放平台的访问密钥",
    30001: "触发限频：稍后重试，或降低查询频率",
}


def load_env(path=ENV_FILE):
    """与 main.py 相同的 .env 读取方式；已存在的环境变量优先。"""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


def mask(secret):
    if len(secret) <= 6:
        return "*" * len(secret)
    return f"{secret[:3]}{'*' * 6}{secret[-2:]}（共 {len(secret)} 位）"


def explain(payload):
    code = payload.get("Code")
    message = payload.get("Message") or payload.get("Msg") or ""
    hint = CODE_HINTS.get(code, "未在此脚本登记的错误码，请对照开放平台文档")
    return f"Code={code} {hint}" + (f"；平台消息：{message}" if message else "")


async def run(term):
    secret = os.getenv("ZHIHU_ACCESS_SECRET", "").strip()
    if not secret:
        print("✗ 未配置 ZHIHU_ACCESS_SECRET")
        print(f"  请在 {ENV_FILE} 里补一行：")
        print("  ZHIHU_ACCESS_SECRET=<知乎开放平台访问密钥>")
        print("  密钥位置：developer.zhihu.com 控制台 → 应用详情 → 访问密钥")
        print("  填好后重启服务，本脚本再跑一次即可。")
        return 1

    print(f"凭据    {mask(secret)}")
    print(f"端点    {sources.ENDPOINT}")
    print(f"查询    {term}（Count=10）")
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(
                sources.ENDPOINT,
                params={"Query": term, "Count": 10},
                headers=sources.auth_headers(secret),
            )
    except httpx.HTTPError as error:
        print(f"✗ 无法连接：{type(error).__name__}: {error}")
        return 1

    print(f"HTTP    {response.status_code}")
    if response.status_code != 200:
        print(f"✗ 请求未通过：{response.text[:400]}")
        return 1
    try:
        payload = response.json()
    except ValueError:
        print(f"✗ 返回的不是 JSON：{response.text[:200]}")
        return 1

    print(f"结果    {explain(payload)}")
    if payload.get("Code") != 0:
        return 1

    items = (payload.get("Data") or {}).get("Items")
    if not isinstance(items, list):
        print("✗ 响应里没有 Data.Items")
        return 1

    answers = sources.filter_answers(items)
    print(f"条目    {len(items)} 条返回，{len(answers)} 条可用（仅保留 https://www.zhihu.com/.../answer/... 原始回答）")
    for item in answers[:5]:
        print(f"        · {item['title'][:40]}  {item['url']}")
    if not answers:
        print("      本次没有可用的知乎原始回答，换一个查询词试试。")
    print("✓ 知乎检索链路可用")
    return 0


if __name__ == "__main__":
    load_env()
    term = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_TERM
    raise SystemExit(asyncio.run(run(term)))
