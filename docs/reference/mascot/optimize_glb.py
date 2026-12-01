"""把混元输出的 mascot3d.glb 压到适合网页加载的体积。

原始文件 9.17MB，其中 8.21MB 是一张 4096x4096 的 PNG 纹理，
网格本身只有 22369 个顶点 / 40000 个三角面，不需要简化。
所以这里只做一件事：把纹理降采样并转成 JPEG，其余二进制原样搬运。

用法：
    python docs/reference/mascot/optimize_glb.py

输出：
    web/public/models/liukanshan.glb
    docs/reference/mascot/optimize-report.txt
"""

import io
import json
import struct
from pathlib import Path

from PIL import Image

BASE = Path(__file__).resolve().parent
ROOT = BASE.parents[2]
SRC = BASE / "mascot3d.glb"
DST = ROOT / "web" / "public" / "models" / "liukanshan.glb"
REPORT = BASE / "optimize-report.txt"

TEXTURE_MAX = 1024
JPEG_QUALITY = 88
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942


def read_glb(path):
    raw = path.read_bytes()
    magic, version, total = struct.unpack("<III", raw[:12])
    if magic != 0x46546C67 or version != 2:
        raise SystemExit(f"不是合法的 glTF 2.0 二进制：{path}")
    offset, chunks = 12, {}
    while offset < total:
        length, kind = struct.unpack("<II", raw[offset:offset + 8])
        chunks[kind] = raw[offset + 8:offset + 8 + length]
        offset += 8 + length
    gltf = json.loads(chunks[JSON_CHUNK].decode("utf-8").rstrip("\x00 "))
    return gltf, chunks[BIN_CHUNK]


def shrink_texture(png_bytes):
    image = Image.open(io.BytesIO(png_bytes))
    original_size = image.size
    if max(original_size) > TEXTURE_MAX:
        image = image.resize((TEXTURE_MAX, TEXTURE_MAX), Image.LANCZOS)
    if image.mode != "RGB":
        image = image.convert("RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    return buffer.getvalue(), original_size, image.size


def rebuild(gltf, bin_chunk, jpeg_bytes):
    """把新的 JPEG 追加进 BIN，并让图片 bufferView 指向它。"""
    image_view = gltf["images"][0]["bufferView"]
    view = gltf["bufferViews"][image_view]
    start = view.get("byteOffset", 0)
    end = start + view["byteLength"]

    head = bin_chunk[:start]
    tail = bin_chunk[end:]  # 该 view 是最后一个，理论上 tail 为空
    if tail.strip(b"\x00"):
        raise SystemExit("图片 bufferView 不在缓冲区末尾，需要重排偏移")

    # 顶点数据必须按 4 字节对齐，这里补齐后再接图片
    padding = (-len(head)) % 4
    head = head + b"\x00" * padding

    view["byteOffset"] = len(head)
    view["byteLength"] = len(jpeg_bytes)
    gltf["images"][0]["mimeType"] = "image/jpeg"
    gltf["images"][0].pop("name", None)

    new_bin = head + jpeg_bytes
    new_bin += b"\x00" * ((-len(new_bin)) % 4)
    gltf["buffers"][0]["byteLength"] = len(new_bin)
    return gltf, new_bin


def write_glb(path, gltf, bin_chunk):
    payload = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    payload += b" " * ((-len(payload)) % 4)
    total = 12 + 8 + len(payload) + 8 + len(bin_chunk)
    chunks = struct.pack("<II", len(payload), JSON_CHUNK) + payload
    chunks += struct.pack("<II", len(bin_chunk), BIN_CHUNK) + bin_chunk
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, total) + chunks)


def main():
    gltf, bin_chunk = read_glb(SRC)
    image_view = gltf["images"][0]["bufferView"]
    view = gltf["bufferViews"][image_view]
    offset = view.get("byteOffset", 0)
    png_bytes = bin_chunk[offset:offset + view["byteLength"]]

    jpeg_bytes, original_size, new_size = shrink_texture(png_bytes)
    gltf, new_bin = rebuild(gltf, bin_chunk, jpeg_bytes)
    write_glb(DST, gltf, new_bin)

    src_kb = SRC.stat().st_size / 1024
    dst_kb = DST.stat().st_size / 1024
    lines = [
        f"source           {SRC.name}  {src_kb:.0f} KB",
        f"output           {DST}  {dst_kb:.0f} KB",
        f"reduction        {100 - dst_kb / src_kb * 100:.1f}%",
        f"texture before   {original_size[0]}x{original_size[1]} PNG {len(png_bytes) / 1024:.0f} KB",
        f"texture after    {new_size[0]}x{new_size[1]} JPEG q{JPEG_QUALITY} {len(jpeg_bytes) / 1024:.0f} KB",
        f"vertices         {gltf['accessors'][0]['count']}",
        f"indices          {gltf['accessors'][3]['count']}",
        f"animations       {len(gltf.get('animations', []))}",
        f"skins            {len(gltf.get('skins', []))}",
    ]
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
