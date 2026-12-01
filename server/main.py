"""Anonymous same-origin reading service. No article or user-history storage."""
from collections import OrderedDict
import json
from pathlib import Path
import time
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from explanations import MODES, chat, explain
from discovery import discover
from sources import cached_search, public_term

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
windows = OrderedDict()
BYTE_LIMIT = 90000


def reply(data, status=200):
    return JSONResponse(data, status_code=status, headers={"Cache-Control":"no-store"})


def error(message, status):
    return reply({"status":"error","message":message},status)


def allowed(client):
    now = time.monotonic()
    while windows and next(iter(windows.values()))[0] <= now:
        windows.popitem(last=False)
    expires, count = windows.get(client,(now+60,0))
    if count >= 24 or (client not in windows and len(windows)>=4096):
        return False
    windows[client] = (expires,count+1)
    return True


async def read_payload(request):
    if request.headers.get("content-type","").split(";")[0].strip().lower() != "application/json":
        return None,error("请求需要 JSON。",400)
    raw = bytearray()
    async for part in request.stream():
        if len(raw)+len(part)>BYTE_LIMIT:
            return None,error("请求过大。",413)
        raw.extend(part)
    try:
        value = json.loads(raw)
    except (ValueError, RecursionError):
        value = None
    if not isinstance(value,dict):
        return None,error("请求格式无效。",400)
    return value,None


@app.get("/api/health")
async def health():
    return reply({"status":"ok"})


@app.post("/api/{action}")
async def submit(action:str,request:Request):
    if action not in ("sources","explain","concepts"):
        return error("接口不存在。",404)
    length = request.headers.get("content-length","")
    if length.isdecimal() and (len(length)>8 or int(length)>BYTE_LIMIT):
        return error("请求过大。",413)
    if not allowed(request.client.host if request.client else "local"):
        return error("请求较多，请稍后再试。",429)
    data, failure = await read_payload(request)
    if failure is not None:
        return failure
    if action=="sources":
        term = data.get("term")
        if set(data)!={"term"} or not public_term(term) or not term.strip():
            return error("仅支持查询简短的公开知识概念。",400)
        result = await cached_search(term.strip())
    elif action=="concepts":
        passage = data.get("text")
        if set(data)!={"text"} or not isinstance(passage,str) or not 1<=len(passage.strip())<=20000 or len(passage)>20000:
            return error("请提供不超过 20,000 字的原文。",400)
        result = await discover(passage,chat)
    else:
        focus,context,mode,domain = (data.get("focus"),data.get("context"),data.get("mode","plain"),data.get("domain",""))
        if (set(data)-{"focus","context","mode","domain"} or not all(isinstance(v,str) for v in (focus,context,mode,domain))
                or not 1<=len(focus)<=400 or not focus.strip() or len(context)>1600 or focus not in context
                or mode not in MODES or len(domain)>60 or (mode=="analogy" and not domain.strip())):
            return error("请在原文中选取最多 400 字，并选择有效的解释方式。",400)
        result = await explain({"focus":focus,"context":context,"mode":mode,"domain":domain if mode=="analogy" else ""})
    status = result.get("http",200)
    return reply({k:v for k,v in result.items() if k!="http"},status)


dist = Path(__file__).resolve().parent.parent/"web"/"dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist,html=True))
