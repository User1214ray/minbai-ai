# 方言支持矩阵 / Dialect support matrix

生成自 `server/data/dialect_registry.json` v1.1.0（2026-12-02）。重跑 `cd server && .venv/Scripts/python tools/report.py` 可得到同一张表。每个地区变体单独登记；「上海话」只代表上海市区话，不代表全部吴语。状态含义：`已验证/verified` 有达标证据；`原型/prototype` 仅原型样例；`待验证/pending` 供应商文档声明支持但本项目无样本；`仅引用/link only` 只保留出处链接；`待接入/not integrated` 尚未实现；`不适用/n/a`。

Generated from `server/data/dialect_registry.json` v1.1.0 (2026-12-02). Re-run `cd server && .venv/Scripts/python tools/report.py` to reproduce. Each regional variety is registered separately: Shanghainese here means urban Shanghainese only, not all Wu varieties.

<!-- 自动生成 / generated from dialect_registry.json v1.1.0 -->

## 覆盖矩阵 / Coverage matrix

| 地区变体 / Variety | 词典覆盖 | ASR 转写 | 音频方言识别 | 方言口语生成 | TTS 音色 | 回退 / Fallback |
|---|---|---|---|---|---|---|
| 普通话 / Mandarin | 不适用 / n/a | 待验证 / pending `zh` | 待验证 / pending | 不适用 / n/a | 原型 / prototype Cherry | text |
| 粤语 / Cantonese | 仅引用 / link only | 原型 / prototype `yue` | 原型 / prototype | 待验证 / pending | 原型 / prototype Rocky | mandarin |
| 四川话 / Sichuanese | 仅引用 / link only | 待验证 / pending `zh` | 待验证 / pending | 待验证 / pending | 待验证 / pending Eric | mandarin |
| 闽南语 / Minnan / Hokkien | 仅引用 / link only | 待验证 / pending `zh` | 待验证 / pending | 待验证 / pending | 待验证 / pending Roy | mandarin |
| 上海话 / Shanghainese | 仅引用 / link only | 待验证 / pending `zh` | 待验证 / pending | 待验证 / pending | 待验证 / pending Jada | mandarin |
| 北京话 / Beijing dialect | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated Dylan | mandarin |
| 陕西话 / Shaanxi dialect | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated Marcus | mandarin |
| 南京话 / Nanjing dialect | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated Li | mandarin |
| 天津话 / Tianjin dialect | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated | 待接入 / not integrated Peter | mandarin |

## 每列证据 / Evidence by column

| 阶段 / Stage | 供应商与模型 / Provider, model | 文档证据 / Evidence | 本项目证据 / Project evidence |
| --- | --- | --- | --- |
| 词典 / Lexicon | 粤典 words.hk、教育部《臺灣台語常用詞辭典》、Wiktionary | 各词条原始链接见台账；释义为本项目自写短释，未镜像词典原文、例句或音频 | 4 条已核对词条；只作应用侧用词提示，不作训练来源 |
| ASR | 阿里云百炼 `qwen3-asr-flash` | 官方 API 页 2026-12-02 抓取：`zh`：中文（普通话、四川话、闽南语、吴语）；`yue`：粤语；“若音频语种不确定，或包含多种语种……请勿指定该参数”；annotation.language 在指定 language 时与参数一致 | 原型粤语有 1 条成功样例；普通话/其他方言真人样本未采集。手选时 `yue`→`yue`，其余→`zh`；自动模式不指定 language |
| 音频方言识别 | 阿里云百炼 `qwen3-omni-flash` | 官方页 2026-12-02 抓取：方言列表“四川话、上海话、粤语、闽南语、陕西话、南京话、天津话、北京话”；仅支持流式输出；Base64 <10MB | 原型粤语可用、上海话曾需手选；仅在本项目登记的 5 种方言中输出标签，其他一律 `unknown` |
| 方言口语稿 | 阿里云百炼文本模型（当前 `qwen-plus`） | 供应商文档只覆盖通用文本生成，不承诺方言质量 | 原型有 1 条粤语样例；母语者听审未做。服务端检查数字/百分号是否保留，丢失则丢弃口语稿并保留普通话文字 |
| TTS | 阿里云百炼 `qwen3-tts-flash` | 官方音色列表（页面更新 2026-11-30）逐行列明：Cherry=中文（普通话）、Rocky=中文（粤语）、Eric=中文（四川话）、Roy=中文（闽南语）、Jada=中文（上海话）；Dylan/Li/Marcus/Peter 为北京/南京/陕西/天津话 | 原型有合成样例；真人听审与设备兼容未测。音频 URL 只接受供应商结果域名并转 https |

References / 参考：[Qwen ASR API](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) · [Qwen Omni](https://help.aliyun.com/zh/model-studio/qwen-omni) · [Qwen3-TTS 音色 / voices](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list)

## 上线门槛（待与项目方确认）/ Proposed release gates

这些是建议值，尚无目标样本，**不是已通过的验收结果**。/ Proposed thresholds only — no target samples yet, **not a passed acceptance result**.

| 指标 / Metric | 建议门槛 / Proposed gate | 当前 / Current |
| --- | --- | --- |
| 转写字错率 CER（普通话 / 粤语 / 其余） | ≤ 10% / ≤ 15% / 逐方言待定 | 待验 / pending |
| 阅读专有词准确率 | ≥ 90% | 待验 / pending |
| 识别混淆与拒判 | 跨方言误判 ≤ 5%；低置信与混说拒判率按场景记录 | 待验 / pending |
| 方言口语稿听审 | 关键信息保真 ≥ 95%，自然度和发音由母语者分别打分 | 待验 / pending |
| 端到端延迟 | 文字 P95 ≤ 4 s，首个音频 P95 ≤ 8 s（样本数/设备/网络需注明） | 待验 / pending |
| 设备 | 桌面 Chromium、iPhone Safari、iPhone 抖音内置浏览器各 ≥ 20 条 | 待验 / pending |

混说（粤普等）必须单独记录：当前实现把带粤语标记且含其他语言标记的结果判为 `unknown`，并提示选择；这属于设计行为，不等于准确率达标。/ Mixed speech is recorded separately: the current implementation abstains when a Cantonese tag coexists with another tag; that is designed behavior, not an accuracy result.

详见 / See [来源与授权台账](SPEECH-SOURCE-LEDGER.md)、[测试与真机报告](VOICE-FRAMEWORK-INTEGRATION.md)。
