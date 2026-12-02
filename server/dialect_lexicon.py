"""Small, reviewed index of dialect cues and their original entries."""
from urllib.parse import quote


def wiktionary(term):
    return "https://en.wiktionary.org/wiki/" + quote(term)


# Glosses are short paraphrases. No dictionary text, examples or audio is mirrored.
ENTRIES = (
    (("乜嘢",), "粤语", "什么", "粤典", "https://words.hk/zidin/" + quote("乜嘢")),
    (("啷个", "啷個"), "四川话", "可能在问怎么、什么或为什么，按句意判断", "Wiktionary", wiktionary("啷個")),
    (("按怎",), "台湾台语", "怎么或怎样，常用来问原因或方式", "教育部《臺灣台語常用詞辭典》",
     "https://sutian.moe.edu.tw/zh-hant/su/5022/"),
    (("啥物事",), "北部吴语", "什么或什么东西", "Wiktionary", wiktionary("啥物事")),
)
VOICE_LABELS = {"mandarin":"普通话", "yue":"粤语", "sichuan":"四川话", "hokkien":"闽南语", "wuu":"上海话"}
VARIETY_VOICES = {"粤语":"yue", "四川话":"sichuan", "台湾台语":"hokkien"}


def dialect_hints(question):
    return [
        {"term": term, "variety": variety, "gloss": gloss, "publisher": publisher, "url": url}
        for forms, variety, gloss, publisher, url in ENTRIES
        if (term := next((form for form in forms if form in question), ""))
    ]


def voice_from_words(question):
    matches = {VARIETY_VOICES[entry["variety"]] for entry in dialect_hints(question)
               if entry["variety"] in VARIETY_VOICES}
    return next(iter(matches)) if len(matches) == 1 else "unknown"
