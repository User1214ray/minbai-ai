# 方言词库导入 / Dialect lexicon import

可重复流程；所有校验失败都不会改动现有词库。/ Repeatable import; any validation error leaves the current data untouched.

## 数据格式 / Format

`server/data/dialect_lexicon.json`：

```json
{
  "version": "1.0.0",
  "updated": "2026-12-02",
  "entries": [{
    "id": "yue-mat-je",
    "forms": ["乜嘢"],
    "dialect": "yue",
    "gloss": "什么",
    "sourceId": "words.hk",
    "url": "https://words.hk/zidin/%E4%B9%9C%E5%98%A2"
  }]
}
```

- `version` 必须高于当前版本（语义化三段式）；/ must be greater than the current semantic version.
- `id` 唯一，`forms` 同一方言内去重；/ unique IDs and no duplicate `(form, dialect)` pair.
- `dialect` 必须是注册表中的非普通话方言；`sourceId` 必须先在来源台账登记；`url` 必须是 https。
- `gloss` 是 1–60 字的本项目自写短释，不镜像词典原文、例句或音频。
- Doubles as a guard against re-importing links as licensed data: sources with `reuse: link-only` may be cited but their text is not copied.

## 命令 / Commands

```bash
cd server
# 只校验，不写入 / validate only
.venv/Scripts/python import_lexicon.py path/to/new-words.json --check
# 校验通过后发布；上一版备份为 dialect_lexicon.prev.json / publish and back up
.venv/Scripts/python import_lexicon.py path/to/new-words.json
```

发布前用同一个校验器重新读取临时文件，再原子替换；`dialect_lexicon.py` 加载时若当前文件损坏会自动回退上一版，并在 `/api/v1/capabilities` 的 `speech.lexicon.status` 中报 `previous`。/ Before publishing, the temp file is re-read through the same validator; the loader falls back to the previous copy if the current file breaks and reports `speech.lexicon.status: previous`.

`server/tests/test_speech.py` 覆盖：重复词条、未知方言、未知来源、非 https 链接、空释义、ID 缺失、版本倒退、写入失败后文件不变、损坏文件的回退。/ Covered by tests: duplicates, unknown variety/source, non-https links, empty gloss, missing ID, version regression, no writes on failure and fallback on a broken file.
