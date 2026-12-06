"""Anonymous same-origin reading service. No article or user-history storage."""
from collections import OrderedDict
import json
import os
from pathlib import Path
import time
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from explanations import MODES, chat, explain
from grounded import grounded_explain
from discovery import discover
from sources import cached_search, public_term
from commands import MAX_COMMAND, resolve
from media import MAX_IMAGE_BYTES, decode_image, interpret_screen
from dialect_registry import REGISTRY
from reading_audio import (ASR_LANGUAGES, DIRECT_LANGUAGES, SPEAKABLE, capabilities as speech_capabilities,
                           synthesize, transcribe, understand)
from simplification import MAX_CHARS, simplify
from zhihu_oauth import router as zhihu_oauth_router

BASE_DIR = Path(__file__).resolve().parent


def load_env_file():
    """Read server/.env without overriding real process variables. Never committed."""
    env = BASE_DIR/".env"
    if not env.is_file():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=",1)
        os.environ.setdefault(key.strip(), value.strip())


load_env_file()

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(zhihu_oauth_router)
windows = OrderedDict()
media_windows = OrderedDict()
speech_windows = OrderedDict()
BYTE_LIMIT = 90000
MEDIA_BYTE_LIMIT = 2900000
SPEECH_BYTE_LIMIT = 570_000


def reply(data, status=200):
    return JSONResponse(data, status_code=status, headers={"Cache-Control":"no-store"})


def error(message, status):
    return reply({"status":"error","message":message},status)


def allowed(client, limit=24, store=None):
    store = windows if store is None else store
    now = time.monotonic()
    while store and next(iter(store.values()))[0] <= now:
        store.popitem(last=False)
    expires, count = store.get(client,(now+60,0))
    if count >= limit or (client not in store and len(store)>=4096):
        return False
    store[client] = (expires,count+1)
    return True


async def read_payload(request, limit=BYTE_LIMIT):
    if request.headers.get("content-type","").split(";")[0].strip().lower() != "application/json":
        return None,error("请求需要 JSON。",400)
    raw = bytearray()
    async for part in request.stream():
        if len(raw)+len(part)>limit:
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
    return reply({"status":"ok",
                  "text_model":bool(os.getenv("READER_AI_API_KEY") and os.getenv("READER_AI_MODEL")),
                  "vision_model":bool(os.getenv("READER_VISION_MODEL")),
                  "zhihu":bool(os.getenv("ZHIHU_ACCESS_SECRET","").strip())})


@app.get("/api/v1/capabilities")
async def capabilities():
    configured = bool(os.getenv("READER_AI_API_KEY") and os.getenv("READER_AI_MODEL"))
    zhihu = bool(os.getenv("ZHIHU_ACCESS_SECRET","").strip())
    speech = speech_capabilities()
    return reply({"status":"ok","text":configured,
                  "screen":bool(configured and os.getenv("READER_VISION_MODEL")),
                  "zhihu":zhihu,
                  "transcription":"browser",
                  "cloudSpeech":speech["available"],
                  "speech":speech,
                  "note":"语音唤醒由浏览器处理，只返回文字。点「发送转写」或「发送录音并提问」才会发送录音；云端朗读只发送要朗读的回答；截图仅在确认后发送一次。",
                  "limits":{"command":MAX_COMMAND,"focus":400,"context":1600,
                            "imageBytes":MAX_IMAGE_BYTES,"question":200,
                            "speechSeconds":speech["maxSeconds"],"speechText":speech["maxTextChars"]}})


@app.post("/api/v1/commands")
async def voice_command(request:Request):
    if not allowed(request.client.host if request.client else "local"):
        return error("请求较多，请稍后再试。",429)
    data, failure = await read_payload(request)
    if failure is not None:
        return failure
    if set(data)-{"command","focus","context"}:
        return error("指令包含不支持的字段。",400)
    command = data.get("command")
    focus, context = data.get("focus",""), data.get("context","")
    if (not isinstance(focus,str) or not isinstance(context,str) or len(focus)>400
            or len(context)>1600 or (focus and focus not in context)):
        return error("选区信息无效，请重新在原文中选择。",400)
    decision = resolve(command, bool(focus.strip()))
    if decision["action"] != "answer":
        return reply({"status":"ok",**decision})
    mode = decision["mode"]
    domain = decision.get("domain","")
    result = await explain({"focus":focus,"context":context,"mode":mode,
                            "domain":domain if mode=="analogy" else ""})
    status = result.get("http",200)
    return reply({"action":"answer","mode":mode,**{k:v for k,v in result.items() if k!="http"}},status)


@app.post("/api/v1/screen/interpret")
async def screen_interpret(request:Request):
    if not allowed(request.client.host if request.client else "local",limit=12,store=media_windows):
        return error("图像请求较多，请稍后再试。",429)
    data, failure = await read_payload(request,MEDIA_BYTE_LIMIT)
    if failure is not None:
        return failure
    if set(data)!={"image","question"}:
        return error("只接受一张已确认的截图和一个问题。",400)
    question = data.get("question")
    if not isinstance(question,str) or not 1<=len(question.strip())<=200:
        return error("请用 1 到 200 字说明想理解什么。",400)
    problem = decode_image(data.get("image"))
    if problem:
        return error(problem,400)
    result = await interpret_screen(data["image"],question.strip())
    status = result.get("http",200)
    return reply({k:v for k,v in result.items() if k!="http"},status)


@app.post("/api/v1/reading-speech/{action}")
async def reading_speech(action:str, request:Request):
    if action not in ("transcribe","understand","synthesize"):
        return error("接口不存在。",404)
    if not allowed(request.client.host if request.client else "local",limit=10,store=speech_windows):
        return error("语音请求较多，请稍后再试。",429)
    data, failure = await read_payload(request,5_000 if action=="synthesize" else SPEECH_BYTE_LIMIT)
    if failure is not None:
        return failure
    if action != "synthesize":
        encoded, language = data.get("audio"), data.get("language")
        accepted = DIRECT_LANGUAGES if action == "understand" else ASR_LANGUAGES
        if set(data)!={"audio","language"} or not isinstance(encoded,str) or not isinstance(language,str) or language not in accepted:
            return error("请提供一段录音并选择语种。",400)
        result = await (understand if action == "understand" else transcribe)(encoded,language)
    else:
        text = data.get("text")
        dialect = data.get("dialect","mandarin")
        if set(data)-{"text","dialect"} or not isinstance(text,str) or not 1<=len(text.strip())<=600 or not text.strip():
            return error("每次可朗读 1 到 600 字。",400)
        if not isinstance(dialect,str) or dialect not in SPEAKABLE:
            return error("这种话暂时没有可用的朗读音色，可以阅读文字。",400)
        result = await synthesize(text.strip(),dialect)
    return reply({k:v for k,v in result.items() if k!="http"},result.get("http",200))


@app.post("/api/{action}")
async def submit(action:str,request:Request):
    if action not in ("sources","explain","concepts","simplify","grounded-explain"):
        return error("接口不存在。",404)
    length = request.headers.get("content-length","")
    if length.isdecimal() and (len(length)>8 or int(length)>BYTE_LIMIT):
        return error("请求过大。",413)
    if not allowed(request.client.host if request.client else "local"):
        return error("请求较多，请稍后再试。",429)
    data, failure = await read_payload(request)
    if failure is not None:
        return failure
    if action=="grounded-explain":
        focus, context, query, mode = (data.get("focus"), data.get("context"), data.get("query"), data.get("mode", "plain"))
        if (set(data)-{"focus","context","query","mode"}
                or not all(isinstance(v,str) for v in (focus,context,query,mode))
                or not 1<=len(focus)<=48 or not focus.strip() or len(context)>1600
                or focus not in context or not public_term(query) or focus not in query
                or mode not in ("plain","simpler")):
            return error("请选择原文中的简短词语后重试。",400)
        result = await grounded_explain({"focus":focus,"context":context,"query":query,"mode":mode})
    elif action=="sources":
        term = data.get("term")
        if set(data)!={"term"} or not public_term(term) or not term.strip():
            return error("仅支持查询简短的公开知识概念。",400)
        result = await cached_search(term.strip())
    elif action=="concepts":
        passage = data.get("text")
        if set(data)!={"text"} or not isinstance(passage,str) or not 1<=len(passage.strip())<=20000 or len(passage)>20000:
            return error("请提供不超过 20,000 字的原文。",400)
        result = await discover(passage,chat)
    elif action=="simplify":
        passage = data.get("text")
        if set(data)!={"text"} or not isinstance(passage,str) or not 1<=len(passage.strip())<=MAX_CHARS:
            return error("简明版支持 1 到 8,000 字的文章，请分篇阅读。",400)
        result = await simplify(passage,chat)
    else:
        focus,context,mode,domain = (data.get("focus"),data.get("context"),data.get("mode","plain"),data.get("domain",""))
        question = data.get("question", "")
        history = data.get("history", [])
        voice_dialect = data.get("voiceDialect","")
        if (set(data)-{"focus","context","mode","domain","question","history","voiceDialect"}
                or not isinstance(voice_dialect,str) or voice_dialect not in ("","auto","unknown",*SPEAKABLE)
                or not isinstance(question,str) or len(question)>300
                or not all(isinstance(v,str) for v in (focus,context,mode,domain))
                or not 1<=len(focus)<=400 or not focus.strip() or len(context)>1600 or focus not in context
                or mode not in MODES or len(domain)>60 or (mode=="analogy" and not domain.strip())):
            return error("请在原文中选取最多 400 字，并选择有效的解释方式。",400)
        if not isinstance(history,list) or len(history)>4 or any(
            not isinstance(turn,dict) or set(turn)!={"question","answer"}
            or not isinstance(turn["question"],str) or not 1<=len(turn["question"])<=300
            or not isinstance(turn["answer"],str) or not 1<=len(turn["answer"])<=550 for turn in history
        ):
            return error("对话上下文格式不正确。",400)
        payload = {"focus":focus,"context":context,"mode":mode,"domain":domain if mode=="analogy" else ""}
        if question.strip():
            payload["question"] = question.strip()
            if history:
                payload["history"] = history
            if voice_dialect:
                payload["voiceDialect"] = "mandarin" if voice_dialect == "unknown" else voice_dialect
        result = await explain(payload)
    status = result.get("http",200)
    return reply({k:v for k,v in result.items() if k!="http"},status)


for candidate in (BASE_DIR/"static", BASE_DIR.parent/"web"/"dist"):
    if candidate.is_dir():
        app.mount("/", StaticFiles(directory=candidate,html=True))
        break
