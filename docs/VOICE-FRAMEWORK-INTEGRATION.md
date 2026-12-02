# 语音框架集成 / Voice framework integration

本页保留首次集成记录。后续真人小样本、桌面 AudioWorklet、供应商条款与发布验收见[语音框架发布验收](VOICE-RELEASE-VALIDATION.md)。 / This page records the initial integration. See [release validation](VOICE-RELEASE-VALIDATION.md) for later human-sample, desktop AudioWorklet, provider terms and release checks.

集成分支 `integrate/dialect-voice-framework`（本地提交 `d06fddf` 起）。基线与移植：主线 `511910b` + 本地未提交无障碍改动先固化成 `d06fddf`，随后逐文件移植原型 `codex/voice-framework-dialect-replies@92ed05c`。原型分叉自 `3197f24`，不是 `511910b` 的祖先；`reading_audio.py`、`CloudReadingSpeech.jsx`、`recordWav.js` 等文件在主线上完全缺失。未合并、未推送、未发布。

Integration branch `integrate/dialect-voice-framework`, based on local commit `d06fddf`: `main@511910b` plus the owner's uncommitted accessibility work was snapshotted first, then the prototype at `92ed05c` was ported file by file. The prototype forked from `3197f24` and is not an ancestor of `511910b`; several speech files were absent from main. Nothing was merged, pushed or published.

## 结构 / Layout

| 层 / Layer | 文件 / Files | 职责 / Responsibility |
| --- | --- | --- |
| 单一注册表 | `server/data/dialect_registry.json`, `server/dialect_registry.py` | 稳定 ID、名称/别名、地区变体、五阶段能力、音色、来源、回退；启动即校验；`/api/v1/capabilities` 发布同一份前端配置 |
| 供应商适配 | `server/speech_transport.py`, `speech_asr.py`, `speech_dialect_id.py`, `speech_tts.py` | HTTPS 域名白名单、无重定向跟随、超时/权限/服务错误分类；ASR、音频识别、TTS 各自独立 |
| WAV 校验 | `server/wav_check.py` | RIFF/WAVE、fmt、PCM 1、块长度、16 kHz、单声道、16 位、0.25–12 s、大小上限 |
| 编排 | `server/reading_audio.py`, `server/explanations.py`, `server/main.py` | 手选优先 → ASR 标记 → 音频模型 → 词条 → `unknown`；`spoken` 字段与数字保真检查；兼容 `/api/v1/reading-speech/transcribe`、`/synthesize` |
| 词库与导入 | `server/data/dialect_lexicon.json`, `dialect_lexicon.py`, `import_lexicon.py` | 校验、去重、版本、原子发布、失败回退 |
| 前端 | `web/src/speechConfig.js`, `CloudReadingSpeech.jsx`, `recordWav.js`, `ReadingVoice.jsx` | 只从服务端能力配置派生选项；录音在用户发送前留在本机；具名状态、键盘路径、自动播放被拦给播放按钮 |

## 环境变量 / Environment

复制 `server/.env.example`。`READER_SPEECH_BASE_URL` / `READER_SPEECH_API_KEY` 可留空，此时复用 `READER_AI_*`；仅接受 `dashscope.aliyuncs.com`、`dashscope-intl.aliyuncs.com`、`dashscope-us.aliyuncs.com` 和文档中的 `{WorkspaceId}.{region}.maas.aliyuncs.com`。密钥不入库、不进日志。/ Copy `server/.env.example`. Speech variables fall back to `READER_AI_*`. Only the documented HTTPS hosts are accepted.

## P0 决策 / Decisions

- **手选优先**：选定方言直接作为结果，不再额外请求音频识别；`zh` 只用于普通话与通用中文 ASR 提示。/ Explicit choice wins and skips audio classification.
- **自动模式**：ASR 只信任粤语标记；与另一种语言标记共存判 `mixed` → `unknown`；再依次尝试音频模型、已核对词条；证据不足保留 `unknown` 并提示选择。/ Auto mode prefers the Cantonese ASR tag, then the audio model, then reviewed cue words, and abstains otherwise.
- **文字优先**：口语稿缺失、数字/百分号丢失或合成失败时，完整普通话文字照常显示；普通话播报必须用户主动选择。/ Written Mandarin always survives; Mandarin playback is opt-in.
- **资源与迟到结果**：停止、换文章、离开页面或下一轮提问会释放麦克风、AudioContext、播放器并中止请求；换文后晚到结果被忽略。/ Stop, article change, page hide and a new turn release resources and ignore late responses.
- **音频采集**：优先 AudioWorklet，缺失时降级到已弃用的 ScriptProcessorNode；实际使用路径由 `recordWav` 回报，真机结论待验。/ AudioWorklet preferred with ScriptProcessor fallback; real-device path remains unverified.

## 测试 / Tests

本次已执行 / executed:

| 项目 / Suite | 结果 / Result |
| --- | --- |
| 基线后端 `pytest`（移植前） | 25 passed |
| 基线前端 `npm test`（移植前） | 26 passed |
| 基线浏览器 5 套（核心/助手/语音/屏幕标注/无障碍，移植前） | 全通过 |
| 新后端 `pytest`（含 43 项语音/导入/校验断言） | 68 passed |
| 新前端 `npm test`（含 3 项录音与能力配置断言） | 29 passed |
| 前端生产构建 `npm run build` | 通过 |

**未执行 / not executed**：移植后的浏览器回归。用户明确要求不要重启已取消的测试服务，因此 `web/tests/reading-voice-browser.mjs` 已写好（语法检查通过），但未在一台运行中的服务上跑完。需要项目方启动服务后执行：

```bash
cd reader-studio/server && .venv/Scripts/python serve.py      # 或按托管方式启动
cd ../web && npm run build:server && node tests/reading-voice-browser.mjs
node tests/browser.mjs && node tests/assist-browser.mjs && node tests/screen-annotation-browser.mjs && node tests/accessibility-browser.mjs
```

新浏览器套件覆盖 11 组场景：唤醒确认、追问历史、云端中文朗读、方言录音手选/编辑、停止时请求进行中、换文章、合成失败、断网、无麦克风、纯键盘、自动播放被拦。对应断言在 `web/tests/speechDialects.test.js` 与 `server/tests/test_speech.py` 中也有单元级覆盖。

## 延迟测量 / Latency measurement

`server/tools/measure_latency.py` 分别记录 ASR、方言识别、解释、TTS 四个阶段的耗时，并输出 P50/P95、样本数与失败原因；只有设置环境变量并显式确认后才调用真实供应商接口。仓库内不保存音频或密钥。运行示例见脚本头部。

## 待验证项 / Pending

1. 真机证据：桌面 Chromium、iPhone Safari、iPhone 抖音内置浏览器；真人与合成样本分开报告。
2. 获授权真人录音的 CER、专有词准确率、方言混淆/拒判率；母语者听审口语稿和音频。
3. 移植后的浏览器套件与读屏器（NVDA/VoiceOver/TalkBack）实测。
4. AudioWorklet 在真机的可用性、段落级续读能力。
5. 供应商服务协议中的音频数据留存条款、方言准确率承诺、API 声音复刻授权。
6. 合并与公网发布由项目方决定；本分支仅供审核。

详见 / See [覆盖矩阵](DIALECT-COVERAGE-MATRIX.md)、[来源台账](SPEECH-SOURCE-LEDGER.md)、[导入流程](LEXICON-IMPORT.md)、[无障碍路线图](ACCESSIBILITY-ROADMAP.md)。
