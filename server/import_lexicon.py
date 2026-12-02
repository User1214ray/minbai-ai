"""Repeatable lexicon import: validate, deduplicate, version, and never break the last good file.

    python import_lexicon.py new-words.json --check     # report only, writes nothing
    python import_lexicon.py new-words.json             # publish when valid

The candidate must carry a new semantic version. On success the current file is
copied to dialect_lexicon.prev.json and the candidate replaces it atomically.
Any invalid record aborts the import with a precise error and leaves both files untouched.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile

from dialect_lexicon import LEXICON_FILE, PREVIOUS_FILE, validate_lexicon
from dialect_registry import RegistryError, read_json


def import_document(path):
    document = read_json(path)
    entries = validate_lexicon(document)
    current = read_json(LEXICON_FILE) if LEXICON_FILE.is_file() else {"version": "0.0.0", "entries": []}
    return document, entries, current


def version_key(version):
    return tuple(int(part) for part in version.split("."))


def report(document, entries, current):
    counts = {}
    for entry in entries:
        counts[entry["dialect"]] = counts.get(entry["dialect"], 0) + 1
    return (f"词库 {document['version']}（当前 {current.get('version', '无')}）：{len(entries)} 条有效词条，"
            + "，".join(f"{dialect} {count} 条" for dialect, count in sorted(counts.items())))


def publish(document, entries, current):
    if version_key(document["version"]) <= version_key(current.get("version", "0.0.0")):
        raise RegistryError(f"新版本 {document['version']} 必须高于当前版本 {current.get('version')}。")
    if LEXICON_FILE.is_file():
        shutil.copyfile(LEXICON_FILE, PREVIOUS_FILE)
    handle, temp = tempfile.mkstemp(dir=LEXICON_FILE.parent, suffix=".json")
    with os.fdopen(handle, "w", encoding="utf-8") as stream:
        json.dump({"version": document["version"], "updated": document.get("updated", ""),
                   "note": document.get("note", ""), "entries": entries}, stream, ensure_ascii=False, indent=2)
    try:
        # Re-read the temp file through the same validator before it can replace anything.
        validate_lexicon(read_json(temp))
        os.replace(temp, LEXICON_FILE)
    except Exception:
        os.unlink(temp)
        raise
    return report(document, entries, {"version": document["version"]})


def main(argv=None):
    parser = argparse.ArgumentParser(description="校验并发布方言词库。")
    parser.add_argument("path", type=Path, help="候选词库 JSON 文件")
    parser.add_argument("--check", action="store_true", help="只校验，不写入")
    args = parser.parse_args(argv)
    try:
        document, entries, current = import_document(args.path)
        message = report(document, entries, current)
        if not args.check:
            message = publish(document, entries, current) + f"，上一版已备份为 {PREVIOUS_FILE.name}。"
    except RegistryError as problem:
        print(f"导入失败，未改动现有词库：{problem}", file=sys.stderr)
        return 1
    print(("校验通过：" if args.check else "已发布：") + message)
    return 0


if __name__ == "__main__":
    sys.exit(main())
