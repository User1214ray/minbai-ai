"""Stage-by-stage speech latency measurement (no credentials or audio are stored).

Real provider calls require explicit consent confirmation and authorised recordings:

    cd server
    .venv/Scripts/python tools/measure_latency.py --live --consent-confirmed \
      --samples path/to/authorised-wavs --device "iPhone Safari" --network wifi \
      --question "这段是什么意思" --focus "利息" --context "本金用于计算利息。"

The script prints redacted aggregate metrics only: P50/P95 per stage, sample count,
failure reasons. It never writes transcripts, audio or keys into the repository.
Without --live it runs a dry-run that validates the sample files and prints the plan.
"""
import argparse
import asyncio
import json
import statistics
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx
from dialect_registry import REGISTRY
from explanations import ca_bundle
from speech_asr import data_uri, transcribe as asr_transcribe
from speech_dialect_id import identify
from speech_tts import approved_audio_url, synthesize
from speech_transport import config
from wav_check import validate_wav

STAGES = ("asr", "dialectId", "explain", "tts", "audio-first-byte")


def percentile(values, p):
    if not values:
        return None
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, round((len(ordered) - 1) * p)))
    return round(ordered[index] * 1000, 1)


async def first_audio_byte(url):
    """Time to the first downloaded audio chunk, validating every redirect hop."""
    from speech_tts import MAX_REDIRECTS

    current = approved_audio_url(url)
    if not current:
        return None
    async with httpx.AsyncClient(timeout=15.0, verify=ca_bundle(), follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            start = time.monotonic()
            async with client.stream("GET", current) as response:
                if response.is_redirect:
                    current = approved_audio_url(response.headers.get("location", ""))
                    if not current:
                        return None
                    continue
                if not response.is_success:
                    return None
                async for _ in response.aiter_bytes():
                    return time.monotonic() - start
    return None


async def explain_once(question, focus, context):
    from explanations import explain

    start = time.monotonic()
    result = await explain({"focus": focus, "context": context, "mode": "brief", "question": question})
    return (time.monotonic() - start) if result.get("status") == "ok" else None


async def measure(path, question, focus, context, language="yue"):
    raw = path.read_bytes()
    problem = validate_wav(raw)
    if problem:
        return {stage: None for stage in STAGES}, problem["message"]
    uri = data_uri(raw)
    failures = []
    result = {}
    start = time.monotonic()
    transcript = await asr_transcribe(uri, language)
    result["asr"] = time.monotonic() - start if transcript.get("status") == "ok" else None
    if not result["asr"]:
        failures.append("asr:" + transcript.get("kind", "error"))
    start = time.monotonic()
    dialect = await identify(uri)
    result["dialectId"] = time.monotonic() - start if dialect != "unknown" else None
    if not result["dialectId"]:
        failures.append("dialectId:unknown-or-error")
    result["explain"] = await explain_once(question, focus, context)
    if not result["explain"]:
        failures.append("explain:error")
    start = time.monotonic()
    spoken = await synthesize("这是一段用于延迟测量的短句。", dialect if dialect != "unknown" else "mandarin")
    result["tts"] = time.monotonic() - start if spoken.get("status") == "ok" else None
    if not result["tts"]:
        failures.append("tts:" + spoken.get("kind", "error"))
    else:
        first = await first_audio_byte(spoken["url"])
        result["audio-first-byte"] = first
        if first is None:
            failures.append("audio:host-rejected-or-timeout")
    return result, failures


def main(argv=None):
    parser = argparse.ArgumentParser(description="测量各语音阶段延迟，仅输出脱敏汇总指标。")
    parser.add_argument("--live", action="store_true", help="真正调用供应商接口")
    parser.add_argument("--consent-confirmed", action="store_true", help="确认录音已获授权")
    parser.add_argument("--samples", type=Path, help="已授权 WAV 文件目录")
    parser.add_argument("--device", default="unspecified")
    parser.add_argument("--network", default="unspecified")
    parser.add_argument("--cold-start", action="store_true")
    parser.add_argument("--language", default="yue")
    parser.add_argument("--question", default="这段是什么意思")
    parser.add_argument("--focus", default="利息")
    parser.add_argument("--context", default="本金用于计算利息。")
    args = parser.parse_args(argv)
    files = sorted(args.samples.glob("*.wav")) if args.samples else []
    if not files:
        print(json.dumps({"status": "error", "message": "没有找到 WAV 样本；未调用任何接口。"}, ensure_ascii=False))
        return 1
    invalid = [str(path.name) for path in files if validate_wav(path.read_bytes())]
    if not args.live:
        print(json.dumps({"status": "dry-run", "samples": len(files), "invalid": invalid,
                          "stages": list(STAGES), "device": args.device, "network": args.network}, ensure_ascii=False))
        return 0
    if not args.consent_confirmed or not config()[1]:
        print(json.dumps({"status": "error", "message": "需要 --consent-confirmed 和可用的语音凭据。"}, ensure_ascii=False))
        return 1
    if invalid:
        print(json.dumps({"status": "error", "message": "样本格式不合规", "files": invalid}, ensure_ascii=False))
        return 1
    collected = {stage: [] for stage in STAGES}
    failures = []
    for path in files:
        timings, problems = asyncio.run(measure(path, args.question, args.focus, args.context, args.language))
        failures.extend(problems)
        for stage, seconds in timings.items():
            if seconds is not None:
                collected[stage].append(seconds)
    summary = {"status": "ok", "sampleCount": len(files), "device": args.device, "network": args.network,
               "coldStart": args.cold_start, "stages": {
                   stage: {"n": len(values), "p50Ms": percentile(values, .5), "p95Ms": percentile(values, .95)}
                   for stage, values in collected.items()},
               "failureReasons": sorted(set(failures))}
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
