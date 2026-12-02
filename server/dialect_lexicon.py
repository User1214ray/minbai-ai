"""Versioned dialect cue words with their original sources.

Entries live in data/dialect_lexicon.json and are validated on load. Glosses are
short paraphrases written for this project; no dictionary text, examples or audio are
mirrored. The words only hint at a variety on the application side and are never a
training source. If the current file is invalid the previous valid copy is used.
"""
import json
from pathlib import Path
import re

from dialect_registry import DATA_DIR, REGISTRY, RegistryError, normalize_alias

LEXICON_FILE = DATA_DIR / "dialect_lexicon.json"
PREVIOUS_FILE = DATA_DIR / "dialect_lexicon.prev.json"
ID_PATTERN = re.compile(r"^[a-z][a-z0-9-]{1,47}$")
MAX_FORM = 12
MAX_GLOSS = 60


def validate_lexicon(document, registry=REGISTRY):
    """Return normalized entries or raise RegistryError. Duplicates are an error."""
    if not isinstance(document, dict):
        raise RegistryError("词库顶层必须是对象。")
    if not isinstance(document.get("version"), str) or not re.fullmatch(r"\d+\.\d+\.\d+", document["version"]):
        raise RegistryError("词库缺少语义化版本号 version。")
    entries = document.get("entries")
    if not isinstance(entries, list) or len(entries) > 5000:
        raise RegistryError("词库 entries 必须是不超过 5000 条的列表。")
    known_sources = {source["id"] for source in registry.sources}
    ids, forms = set(), set()
    normalized = []
    for entry in entries:
        if not isinstance(entry, dict):
            raise RegistryError("词条必须是对象。")
        entry_id = entry.get("id")
        if not isinstance(entry_id, str) or not ID_PATTERN.fullmatch(entry_id):
            raise RegistryError(f"词条 ID 无效：{entry_id!r}")
        if entry_id in ids:
            raise RegistryError(f"词条 ID 重复：{entry_id}")
        ids.add(entry_id)
        words = entry.get("forms")
        if (not isinstance(words, list) or not words
                or any(not isinstance(word, str) or not 1 <= len(word) <= MAX_FORM for word in words)):
            raise RegistryError(f"{entry_id} 的 forms 必须是 1 到 {MAX_FORM} 字的字符串列表。")
        dialect = entry.get("dialect")
        if dialect not in registry.by_id or dialect == "mandarin":
            raise RegistryError(f"{entry_id} 的 dialect 不是已登记的方言：{dialect!r}")
        gloss = entry.get("gloss")
        if not isinstance(gloss, str) or not 1 <= len(gloss.strip()) <= MAX_GLOSS:
            raise RegistryError(f"{entry_id} 的 gloss 需为 1 到 {MAX_GLOSS} 字的自写释义。")
        source_id = entry.get("sourceId")
        if source_id not in known_sources:
            raise RegistryError(f"{entry_id} 引用了未登记的来源：{source_id!r}")
        url = entry.get("url")
        if not isinstance(url, str) or not url.startswith("https://"):
            raise RegistryError(f"{entry_id} 需要 https 出处链接。")
        for word in words:
            key = (word, dialect)
            if key in forms:
                raise RegistryError(f"词条重复：{word}（{dialect}）")
            forms.add(key)
        normalized.append({"id": entry_id, "forms": list(words), "dialect": dialect,
                           "gloss": gloss.strip(), "sourceId": source_id, "url": url})
    return normalized


def _read(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


class Lexicon:
    """Validated entries plus a status describing which file was loaded."""

    def __init__(self, data_dir=DATA_DIR, registry=REGISTRY):
        self.registry = registry
        self.status, self.version, self.entries, self.problem = "empty", "", [], ""
        for label, path in (("current", Path(data_dir) / LEXICON_FILE.name),
                            ("previous", Path(data_dir) / PREVIOUS_FILE.name)):
            document = _read(path)
            if document is None:
                continue
            try:
                self.entries = validate_lexicon(document, registry)
            except RegistryError as problem:
                self.problem = str(problem)
                continue
            self.status, self.version = label, document["version"]
            if label == "current":
                break

    def hints(self, question):
        found = []
        for entry in self.entries:
            word = next((form for form in entry["forms"] if form in question), "")
            if word:
                found.append({"term": word, "variety": self._name(entry["dialect"]),
                              "dialect": entry["dialect"], "gloss": entry["gloss"],
                              "publisher": self._publisher(entry["sourceId"]), "url": entry["url"]})
        return found

    def _name(self, dialect_id):
        return self.registry.labels[dialect_id]

    def _publisher(self, source_id):
        return next((source["org"] for source in self.registry.sources if source["id"] == source_id), source_id)

    def voice_from_words(self, question):
        """A single variety hinted by the words, otherwise unknown."""
        matches = {entry["dialect"] for entry in self.hints(question)}
        return next(iter(matches)) if len(matches) == 1 else "unknown"


LEXICON = Lexicon()
VOICE_LABELS = REGISTRY.labels


def dialect_hints(question):
    return LEXICON.hints(question)


def voice_from_words(question):
    return LEXICON.voice_from_words(question)


__all__ = ["LEXICON", "Lexicon", "VOICE_LABELS", "dialect_hints", "validate_lexicon", "voice_from_words"]
