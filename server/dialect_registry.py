"""The single validated registry of dialect IDs, capabilities, voices and fallbacks.

Both the server adapters and the web client read this registry: the server imports it,
and /api/v1/capabilities publishes the same public view to the browser.
An invalid registry stops the process at import time with a clear message.
"""
import json
from pathlib import Path
import re

DATA_DIR = Path(__file__).resolve().parent / "data"
ID_PATTERN = re.compile(r"^[a-z][a-z0-9-]{1,23}$")
STAGES = ("lexicon", "asr", "dialectId", "spoken", "tts")
SELECTABLE_ASR = ("verified", "prototype", "pending")
SPEAKABLE_TTS = ("verified", "prototype", "pending")


class RegistryError(ValueError):
    """The registry or ledger file does not satisfy the schema."""


def _require(condition, message):
    if not condition:
        raise RegistryError(message)


def read_json(path):
    try:
        value = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as problem:
        raise RegistryError(f"无法读取 {Path(path).name}：{problem.__class__.__name__}") from None
    _require(isinstance(value, dict), f"{Path(path).name} 顶层必须是对象。")
    return value


def validate_registry(registry):
    """Return the normalized dialect list or raise RegistryError."""
    _require(isinstance(registry.get("version"), str) and re.fullmatch(r"\d+\.\d+\.\d+", registry["version"]),
             "注册表缺少语义化版本号 version。")
    providers = registry.get("providers")
    _require(isinstance(providers, dict) and {"asr", "dialectId", "tts"} <= set(providers),
             "注册表缺少 asr / dialectId / tts 供应商配置。")
    for name, provider in providers.items():
        _require(isinstance(provider.get("model"), str) and provider["model"], f"供应商 {name} 缺少 model。")
        _require(isinstance(provider.get("path"), str) and provider["path"].startswith("/"),
                 f"供应商 {name} 缺少 path。")
        _require(isinstance(provider.get("sourceId"), str), f"供应商 {name} 缺少 sourceId。")
    _require(isinstance(providers["tts"].get("audioHosts"), list) and providers["tts"]["audioHosts"],
             "TTS 供应商缺少音频域名白名单 audioHosts。")
    for pattern in providers["tts"]["audioHosts"]:
        try:
            re.compile(pattern)
        except re.error:
            raise RegistryError(f"音频域名白名单不是合法正则：{pattern}") from None
    dialects = registry.get("dialects")
    _require(isinstance(dialects, list) and dialects, "注册表至少需要一个地区变体。")
    ids, aliases, voices = set(), {}, {}
    normalized = []
    for dialect in dialects:
        _require(isinstance(dialect, dict), "地区变体必须是对象。")
        dialect_id = dialect.get("id")
        _require(isinstance(dialect_id, str) and ID_PATTERN.fullmatch(dialect_id), f"非法方言 ID：{dialect_id!r}")
        _require(dialect_id not in ids, f"方言 ID 重复：{dialect_id}")
        ids.add(dialect_id)
        for field in ("name", "nameEn", "region", "regionEn", "audioLabel"):
            _require(isinstance(dialect.get(field), str) and dialect[field].strip(), f"{dialect_id} 缺少 {field}。")
        names = dialect.get("aliases")
        _require(isinstance(names, list) and names and all(isinstance(item, str) for item in names),
                 f"{dialect_id} 的 aliases 必须是非空字符串列表。")
        _require(dialect.get("name") in names, f"{dialect_id} 的用户可见名称必须出现在 aliases 中。")
        for alias in names:
            key = normalize_alias(alias)
            _require(key and key not in aliases, f"别名重复或为空：{alias!r}（{dialect_id}）")
            aliases[key] = dialect_id
        _require(isinstance(dialect.get("variants"), list), f"{dialect_id} 缺少 variants。")
        fallback = dialect.get("fallback")
        _require(fallback == "text" or fallback in dialects_ids(dialects),
                 f"{dialect_id} 的 fallback 必须是已登记的方言或 text。")
        capabilities = dialect.get("capabilities")
        _require(isinstance(capabilities, dict) and set(capabilities) == set(STAGES),
                 f"{dialect_id} 必须声明 {STAGES} 五个阶段的能力。")
        for stage, detail in capabilities.items():
            _require(isinstance(detail, dict) and detail.get("status") in STATUS_VALUES,
                     f"{dialect_id}.{stage} 的 status 无效。")
            if detail["status"] == "pending":
                _require(stage in ("asr", "dialectId", "spoken", "tts"),
                         f"{dialect_id}.{stage} 不能标为 pending，只有供应商能力可以待验证。")
        if capabilities["asr"]["status"] in SELECTABLE_ASR:
            _require(isinstance(capabilities["asr"].get("language"), str) and capabilities["asr"]["language"],
                     f"{dialect_id} 的 ASR 缺少 language。")
        if capabilities["tts"]["status"] in SPEAKABLE_TTS:
            voice = capabilities["tts"].get("voice")
            _require(isinstance(voice, str) and voice and voice not in voices,
                     f"{dialect_id} 的音色缺失或重复：{voice!r}")
            voices[voice] = dialect_id
        for detail in capabilities.values():
            for source_id in detail.get("sourceIds", []):
                _require(isinstance(source_id, str), f"{dialect_id} 的 sourceIds 必须是字符串。")
        normalized.append(dialect)
    for dialect in normalized:
        if dialect["fallback"] != "text":
            target = next(item for item in normalized if item["id"] == dialect["fallback"])
            _require(target["capabilities"]["tts"]["status"] in SPEAKABLE_TTS,
                     f"{dialect['id']} 的回退目标 {dialect['fallback']} 必须有可合成音色。")
    return normalized


def dialects_ids(dialects):
    return {item.get("id") for item in dialects if isinstance(item, dict)}


STATUS_VALUES = {"verified", "prototype", "pending", "link-only", "not-available", "unsupported", "not-applicable"}


def normalize_alias(alias):
    return re.sub(r"[\s\W_]+", "", alias.lower())


def validate_sources(ledger):
    """Return the normalized source list or raise RegistryError."""
    _require(isinstance(ledger.get("version"), str), "台账缺少 version。")
    sources = ledger.get("sources")
    _require(isinstance(sources, list) and sources, "台账至少需要一条来源。")
    kinds = {"lexicon", "recordings", "pronunciation", "asr-model", "dialect-id-model", "tts-model"}
    reuse = {"api-contract", "link-only", "by-permission", "own"}
    seen = set()
    for source in sources:
        _require(isinstance(source, dict), "台账条目必须是对象。")
        source_id = source.get("id")
        _require(isinstance(source_id, str) and re.fullmatch(r"[a-z][a-z0-9.-]{1,47}", source_id),
                 f"非法来源 ID：{source_id!r}")
        _require(source_id not in seen, f"来源 ID 重复：{source_id}")
        seen.add(source_id)
        for field in ("org", "title", "version", "accessed", "coverage", "license", "purpose"):
            _require(isinstance(source.get(field), str) and source[field].strip(), f"{source_id} 缺少 {field}。")
        _require(bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", source["accessed"])), f"{source_id} 的 accessed 需为 YYYY-MM-DD。")
        _require(source.get("kind") in kinds, f"{source_id} 的 kind 无效。")
        _require(source.get("reuse") in reuse, f"{source_id} 的 reuse 无效。")
        _require(source.get("status") in STATUS_VALUES, f"{source_id} 的 status 无效。")
        url = source.get("url", "")
        if source["reuse"] != "by-permission" or url:
            _require(isinstance(url, str) and url.startswith("https://"), f"{source_id} 需要 https 链接。")
    return sources


class Registry:
    """Read-only view over the validated data files."""

    def __init__(self, data_dir=DATA_DIR):
        self.raw = read_json(Path(data_dir) / "dialect_registry.json")
        self.dialects = validate_registry(self.raw)
        ledger = read_json(Path(data_dir) / "speech_sources.json")
        self.sources = validate_sources(ledger)
        known = {source["id"] for source in self.sources}
        for provider in self.raw["providers"].values():
            _require(provider["sourceId"] in known, f"供应商引用了未登记的来源：{provider['sourceId']}")
        for dialect in self.dialects:
            for detail in dialect["capabilities"].values():
                for source_id in detail.get("sourceIds", []):
                    _require(source_id in known, f"{dialect['id']} 引用了未登记的来源：{source_id}")
        self.version = self.raw["version"]
        self.providers = self.raw["providers"]
        self.fallback_policy = self.raw.get("fallbackPolicy", {})
        self.by_id = {dialect["id"]: dialect for dialect in self.dialects}
        self.labels = {dialect["id"]: dialect["name"] for dialect in self.dialects}
        self.aliases = {normalize_alias(alias): dialect["id"]
                        for dialect in self.dialects for alias in dialect["aliases"]}

    def resolve(self, value):
        """Map a user-facing id or alias to a registered dialect id, else None."""
        if not isinstance(value, str):
            return None
        if value in self.by_id:
            return value
        return self.aliases.get(normalize_alias(value))

    def voice(self, dialect_id):
        return self.by_id[dialect_id]["capabilities"]["tts"].get("voice", "")

    def audio_labels(self):
        return [dialect["audioLabel"] for dialect in self.dialects if dialect["capabilities"]["dialectId"]["status"] != "not-available"]

    def audio_hosts(self):
        return [re.compile(pattern) for pattern in self.providers["tts"]["audioHosts"]]

    def source_url(self, source_id):
        return next((source["url"] for source in self.sources if source["id"] == source_id), "")

    def public(self):
        """The view published to the browser: no keys, no internal notes beyond status."""
        return {
            "version": self.version,
            "fallbackPolicy": self.fallback_policy,
            "providers": {name: {"vendor": provider["vendor"], "model": provider["model"],
                                 "url": self.source_url(provider["sourceId"])}
                          for name, provider in self.providers.items()},
            "dialects": [{"id": dialect["id"], "name": dialect["name"], "nameEn": dialect["nameEn"],
                          "region": dialect["region"], "regionEn": dialect["regionEn"],
                          "aliases": dialect["aliases"], "fallback": dialect["fallback"],
                          "capabilities": {stage: {"status": detail["status"]}
                                           for stage, detail in dialect["capabilities"].items()},
                          "voice": dialect["capabilities"]["tts"].get("voice", "")}
                         for dialect in self.dialects],
        }


REGISTRY = Registry()
VOICE_LABELS = REGISTRY.labels
DIALECT_IDS = tuple(REGISTRY.labels)
