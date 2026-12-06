"""Official Zhihu search. Only validated original answer links leave the adapter."""
import asyncio
from html import unescape
from collections import OrderedDict
import os
import re
import time
from urllib.parse import urlsplit
import httpx

from explanations import ca_bundle

CACHE = OrderedDict()
PENDING = {}
ENDPOINT = "https://developer.zhihu.com/api/v1/content/zhihu_search"


def outcome(status, message):
    return {"status":status,"sources":[],"message":message}


def auth_headers(secret, moment=None):
    """知乎开放平台要求的鉴权头。自检脚本复用这里，避免两处各写一份。"""
    return {"Authorization":"Bearer "+secret,
            "X-Request-Timestamp":str(int(time.time() if moment is None else moment)),
            "Content-Type":"application/json"}


def public_term(term):
    return isinstance(term,str) and bool(re.fullmatch(r"[\w\u3400-\u9fff ·-]{1,48}",term)) and not re.search(r"\d{5,}|病历|身份证|银行卡|诊断书|手机号",term)


def filter_answers(items):
    result, seen = [], set()
    for item in items:
        if not isinstance(item,dict) or item.get("ContentType") != "Answer":
            continue
        title, url = item.get("Title"), item.get("Url")
        if not isinstance(url,str) or not isinstance(title,str) or not title.strip():
            continue
        try:
            parts = urlsplit(url)
        except ValueError:
            continue
        if parts.scheme!="https" or parts.netloc not in ("www.zhihu.com","zhihu.com"):
            continue
        match = re.fullmatch(r"/(?:question/\d+/)?answer/(\d+)/?",parts.path)
        if match and match[1] not in seen:
            seen.add(match[1])
            source = {"title":title[:300],"url":url}
            summary = item.get("ContentText")
            if isinstance(summary, str) and summary.strip():
                # Remove search highlight markup; never render upstream HTML.
                source["summary"] = unescape(re.sub(r"<[^>]*>", "", summary[:12000])).strip()[:1600]
            result.append(source)
    return result


async def official_search(term):
    secret = os.getenv("ZHIHU_ACCESS_SECRET","").strip()
    if not secret:
        return outcome("unavailable","本站尚未配置知乎官方授权，可继续阅读本地解释。")
    try:
        async with asyncio.timeout(8), httpx.AsyncClient(timeout=7, verify=ca_bundle()) as client:
            response = await client.get(ENDPOINT,params={"Query":term,"Count":10},
                                        headers=auth_headers(secret))
            if response.status_code in (401,403):
                return outcome("unavailable","知乎授权暂不可用。")
            if response.status_code==429:
                return outcome("limited","知乎检索已限流，请稍后重试。")
            if response.status_code!=200:
                return outcome("error","暂时无法连接知乎。")
            data = response.json()
            if data.get("Code")==30001:
                return outcome("limited","知乎检索已限流，请稍后重试。")
            if data.get("Code")==20001:
                return outcome("unavailable","知乎授权暂不可用。")
            if data.get("Code")!=0 or not isinstance(data["Data"]["Items"],list):
                return outcome("error","知乎返回了异常响应。")
            answers = filter_answers(data["Data"]["Items"])
            if answers:
                return {"status":"ok","sources":answers,"message":""}
            return outcome("empty","本次没有找到可核对的知乎原始回答。")
    except (TypeError, ValueError, AttributeError, KeyError, TimeoutError, httpx.HTTPError):
        return outcome("error","知乎检索中断或超时，请稍后重试。")


async def cached_search(term, lookup=official_search):
    now = time.monotonic()
    for key, (expires, _) in list(CACHE.items()):
        if expires<=now:
            CACHE.pop(key,None)
    if term in CACHE:
        return CACHE[term][1]
    if term not in PENDING:
        async def run():
            try:
                result = await lookup(term)
                if result["status"] in ("ok","empty"):
                    CACHE[term] = (time.monotonic()+180,result)
                    if len(CACHE)>128:
                        CACHE.popitem(last=False)
                return result
            finally:
                PENDING.pop(term,None)
        PENDING[term] = asyncio.create_task(run())
    return await asyncio.shield(PENDING[term])
