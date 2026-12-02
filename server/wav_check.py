"""Strict validation for the browser's 16 kHz mono PCM WAV uploads."""
import struct

SAMPLE_RATE = 16_000
CHANNELS = 1
BITS = 16
MAX_SECONDS = 12.0
MIN_SECONDS = 0.25
BYTES_PER_SAMPLE = CHANNELS * BITS // 8
MAX_AUDIO_BYTES = 410_000
MAX_DATA_BYTES = int(SAMPLE_RATE * MAX_SECONDS) * BYTES_PER_SAMPLE


def _problem(message):
    return {"status": "error", "kind": "audio", "message": message, "http": 400}


def validate_wav(raw):
    """Return None when the bytes are a valid upload, else a failure dict."""
    if not isinstance(raw, (bytes, bytearray)) or len(raw) <= 44:
        return _problem("录音太短或为空，请重新录制。")
    if len(raw) > MAX_AUDIO_BYTES:
        return _problem("录音过大，最长 12 秒。")
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return _problem("录音格式不对，需要 WAV 音频，请重新录制。")
    riff_size = struct.unpack_from("<I", raw, 4)[0]
    if riff_size + 8 != len(raw):
        return _problem("录音文件长度不一致，请重新录制。")
    fmt = None
    data_bytes = None
    offset = 12
    while offset + 8 <= len(raw):
        chunk_id, size = struct.unpack_from("<4sI", raw, offset)
        body = offset + 8
        padded = body + size + (size & 1)
        if padded > len(raw):
            return _problem("录音文件不完整，请重新录制。")
        if chunk_id == b"fmt ":
            if fmt is not None:
                return _problem("录音含重复的 fmt 块，请重新录制。")
            if size < 16:
                return _problem("录音 fmt 块过短，请重新录制。")
            fmt = struct.unpack_from("<HHIIHH", raw, body)
        elif chunk_id == b"data":
            if data_bytes is not None:
                return _problem("录音含多个 data 块，请重新录制。")
            if body + size > len(raw):
                return _problem("录音 data 块长度超出文件，请重新录制。")
            data_bytes = size
        offset = padded
    if offset != len(raw):
        return _problem("录音末尾有多余数据，请重新录制。")
    if fmt is None or data_bytes is None:
        return _problem("录音缺少格式或音频数据，请重新录制。")
    audio_format, channels, rate, byte_rate, block_align, bits = fmt
    if audio_format != 1:
        return _problem("录音需要未压缩的 PCM 格式。")
    if channels != CHANNELS or rate != SAMPLE_RATE or bits != BITS:
        return _problem("录音需要 16 kHz、单声道、16 位。")
    if block_align != BYTES_PER_SAMPLE or byte_rate != SAMPLE_RATE * BYTES_PER_SAMPLE:
        return _problem("录音块对齐信息不一致，请重新录制。")
    samples = data_bytes // BYTES_PER_SAMPLE
    seconds = samples / SAMPLE_RATE
    if seconds < MIN_SECONDS:
        return _problem("录音太短，请说完整的一句话。")
    if seconds > MAX_SECONDS or data_bytes > MAX_DATA_BYTES:
        return _problem("录音最长 12 秒，请分段录制。")
    return None


def wav_bytes(seconds, rate=SAMPLE_RATE, channels=CHANNELS, bits=BITS, audio_format=1, level=8_000):
    """Build a real PCM WAV, used by tests and sample tooling."""
    frames = int(seconds * rate)
    data = struct.pack("<" + "h" * frames * channels, *([level] * frames * channels))
    align = channels * bits // 8
    fmt = struct.pack("<HHIIHH", audio_format, channels, rate, rate * align, align, bits)
    body = b"fmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(data)) + data
    return b"RIFF" + struct.pack("<I", 4 + len(body)) + b"WAVE" + body
