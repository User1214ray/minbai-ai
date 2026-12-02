# 明白 AI 方言与音色接入提示词 / Mingbai AI dialect and voice integration prompt

复制中文版即可开工。如果对方只能访问 GitHub，请先给它一份包含当前本地无障碍改动的基线。

Copy the Chinese or English prompt. If the implementation agent only has GitHub access, give it a baseline containing the local accessibility changes first.

## 中文提示词

你是明白 AI 阅读工作台的语音工程师。项目是 React/Vite + FastAPI，本地目录为 `C:\mingbai-ai\reader-studio`，GitHub 仓库为 `User1214ray/minbai-ai`。我要导入可扩展、有出处的中国方言词库和音色，同时补齐录音、识别、回答、播报与无障碍方面的缺口。用户可用自己的方言提问，刘看山用确认后的方言说话，滚动回答气泡始终显示简体中文普通话。目标用户包括老年人、小朋友、阅读理解困难者、低视力或盲人，以及聋人和听障用户。

### 1. 保住现有功能

- 先查 `git status` 和版本差异。已核对的主线提交为 `511910b`，本地另有尚未提交的无障碍改动。原型位于 `codex/voice-framework-dialect-replies`（`92ed05c`），分叉早于屏幕标注和这批无障碍改动。若只能取得 GitHub 代码，先标出缺失基线，并继续做可独立完成的来源审计和覆盖矩阵。以项目方提供的完整基线开集成分支，逐文件移植。保留本地工作区里的改动。
- 保留可编辑的转写、可滚动并回看的文字问答、最近四轮上下文、统一停止、文章段落定位、屏幕圈画确认流程和键盘替代入口。「这个是什么意思」应使用用户确认的段落或圈画内容，缺少指代时引导选择。确认不会让旧请求覆盖当前文章、当前问答或新语音。
- 先读 `server/reading_audio.py`、`server/dialect_lexicon.py`、`server/explanations.py`、`server/main.py` 和 `web/src/` 下的 `CloudReadingSpeech.jsx`、`ReadingVoice.jsx`、`recordWav.js`、`readingVoiceSources.js`、`speech.js`。复用现有接口 `/api/v1/reading-speech/transcribe`、`/api/v1/reading-speech/synthesize` 和方言口语稿字段 `spoken`。新增能力走兼容扩展。

### 2. 导入方言资料和音色

- 先交付支持矩阵，每个地区变体占一行，分别列出词典覆盖、ASR 转写、音频方言识别、方言口语生成、TTS 音色，每列标明供应商、模型或资料版本、验证状态和证据。地区变体单独登记，例如上海话只代表已验证的上海话范围。覆盖不足标「待接入」「待验证」或「不支持」。优先使用已有真实样本打通普通话和粤语，再逐项验证四川话、闽南语、上海话，之后按授权和样本覆盖分批扩展。
- 当前原型使用 Qwen3-ASR-Flash 和 Qwen3-Omni-Flash。自动识别可使用粤语标记、音频模型和少量词条线索。除了粤语，手选方言目前仍使用通用中文 ASR 提示。原型音色分别为普通话 Cherry、粤语 Rocky、四川话 Eric、闽南语 Roy、上海话 Jada。粤语有成功样例，上海话曾需要手选。逐项复核供应商文档、当前地区可用性和真人效果。
- 用一个可校验的方言注册表集中管理稳定 ID、用户可见名称、地区变体和别名、各阶段的能力、音色 ID、来源 ID 及回退策略。依现有代码拆出 ASR 转写、方言识别和 TTS 供应商适配，前端读取同一份能力配置。给资料导入提供可重复的校验、去重和版本管理。无效记录返回明确错误，失败时保留上一版可用数据。
- 为词条、录音语料、发音标注、ASR 模型、方言判断模型和 TTS 音色分别记来源。台账记录机构、资源或模型名、原始链接、版本或访问日期、覆盖地区、授权范围、用途、验证状态。缺少再利用授权的资料只留引用链接。真人人声或克隆音色必须有明确授权。词条提示只作为应用侧证据，训练来源以供应商证据为准。现有少量词条来自粤典、教育部《臺灣台語常用詞辭典》和 Wiktionary。密钥只通过环境变量提供，沿用 `READER_SPEECH_BASE_URL`、`READER_SPEECH_API_KEY`。仓库和日志只放脱敏样例与汇总指标。

### 3. 按优先级优化语音框架

1. **P0 识别与确认。** 浏览器唤醒基于转写文本，口音判断使用用户主动提交的音频。麦克风状态清晰可见，录音仅在用户明确发送后上传，转写和方言在提交问题前均可修改。手选方言优先。低置信度、无法检测、普通话夹方言时允许保留 `unknown` 并提示选择。方言口语稿和普通话文字保留相同的关键事实、数字、单位、条件与否定。音色不匹配或合成失败时先显示完整文字，普通话播报由用户主动选择。如果本机没有中文音色，可在已有云端能力可用时提供普通话播报。
2. **P0 无障碍与状态。** 使用具名按钮和清晰的等待、录音、处理中、失败、可播放状态，状态变化可由读屏感知。支持键盘、触控、文字提问、手动播放和停止。自动播放受拦后给播放按钮。停止、退页面、换文章或开始下一轮时，释放麦克风和播放器资源，取消可取消的请求并忽略迟到结果。正文朗读和助手回复共用互斥播放规则。若实际只实现停止，按钮写「停止」。段落级续读按真机能力实现。
3. **P1 音频与性能。** 保留当前最长 12 秒、16 kHz 单声道 PCM WAV 的兼容路径。强化服务端 WAV 格式、块长度、采样率、声道、位深、时长和大小校验。实测 AudioWorklet 可用性，再决定如何替换已弃用的 `ScriptProcessorNode`，兼容路径以真机结果为准。分别测 ASR、方言识别、解释和 TTS 延迟，文字生成后立即呈现，播报独立准备。新增语音服务采用供应商级音频域名白名单，对重定向后的目的地同样校验。区分超时、权限及服务失败，提供可操作的提示。

### 4. 验收与交付

- 先跑现有后端、前端和浏览器回归。新增行为有断言，覆盖手选优先、识别拒判、错误 WAV、授权拒绝、断网、导入失败、无麦克风、自动播放被拦、停止时请求尚在进行、离开后返回、换文章、连续追问、文字独立可用。确认键盘可走完所有语音入口的替代路径，读屏可得知状态。
- 使用获授权的真人录音。按地区变体、设备、环境、年龄段列样本数，有条件纳入老年、儿童、慢速或带停顿的语音。报告转写字错率（CER）、阅读专有词准确率、方言识别混淆与拒判率。对粤普等混说记录结果，保留失败样例及其原因。方言母语者听审口语稿和真实音频，分别评估自然度、发音、关键信息保真和易懂程度。
- 用桌面 Chromium、iPhone Safari 和 iPhone 抖音内置浏览器实测。分开报告真实设备、模拟浏览器、合成样本和真人结果。记录从发送问题到文字可读、到首个音频实际可听的 P50/P95，注明样本数、设备、网络和冷启动条件。先测基线，再为各方言设可核对的上线门槛。缺少证据的项目标为待验。
- 交付覆盖矩阵、来源与授权台账、可重复的导入流程、集成分支提交与改动清单、环境变量样例、测试与真机报告、待验证项。按方言资料、语音供应商、前端交互、测试分组。继续沿用项目的浏览器和服务接口，新增文档中英双语。集成分支可供审核，合并与公网发布保留给项目方。

项目参考：[方言原型说明](https://github.com/User1214ray/minbai-ai/blob/codex/voice-framework-dialect-replies/docs/VOICE-FRAMEWORK.md) · [Qwen ASR](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) · [Qwen Omni](https://help.aliyun.com/zh/model-studio/qwen-omni) · [Qwen3-TTS 音色](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list)

## English prompt

You are the speech engineer for Mingbai AI Reader Studio, a React/Vite and FastAPI project in `C:\mingbai-ai\reader-studio` and `User1214ray/minbai-ai` on GitHub. Import extensible, attributable Chinese dialect resources and voices. Readers can ask in their dialect. Liu Kanshan replies in the confirmed dialect while scrollable answer bubbles show standard Mandarin in simplified Chinese. Support older adults, children, readers with comprehension difficulties, blind and low-vision readers, and deaf and hard-of-hearing readers.

1. **Protect the baseline.** Inspect `git status` and compare revisions. Main was checked at `511910b` with uncommitted local accessibility changes. Prototype branch `codex/voice-framework-dialect-replies` at `92ed05c` predates screen annotation and those local changes. With GitHub-only access, flag the missing baseline and start independent source and coverage work. Port the prototype file by file onto a separate branch from the full baseline supplied by the owner. Preserve transcript editing, scrollable history, up to four contextual exchanges, unified stop, keyboard passage selection and screen-annotation confirmation. Ask for a passage or annotation when “this” has no confirmed referent. Review the existing speech, lexicon and explanation code. Preserve the behavior of `/api/v1/reading-speech/transcribe`, `/api/v1/reading-speech/synthesize` and the `spoken` field.
2. **Audit coverage and sources.** Build a matrix by regional variety for dictionary data, ASR, audio-based dialect identification, dialect-script generation and TTS. Include provider or data version, evidence and status for every cell. Use available real recordings to validate Mandarin and Cantonese first, then validate Sichuanese, Minnan and Shanghainese individually. The prototype uses Qwen3-ASR-Flash and Qwen3-Omni-Flash, with Cherry, Rocky, Eric, Roy and Jada respectively. Explicit dialect hints currently use generic Chinese ASR except for Cantonese. Cantonese has a working example and Shanghainese has required manual selection. Catalog lexicon, recordings, pronunciation labels, ASR, dialect identification models and voices independently. Record organization, title, link, version or access date, regional coverage, permitted uses and validation. Cite resources with uncertain reuse rights without importing their data. Require explicit authorization for human recordings and cloned voices. Keep credentials in `READER_SPEECH_BASE_URL` and `READER_SPEECH_API_KEY`, and keep private recordings and credentials out of Git and logs.
3. **Integrate the framework.** Use a validated dialect registry with stable IDs, names, regional variants, aliases, provider capabilities, voice IDs, source IDs and fallback rules. Use provider adapters for ASR, dialect identification and TTS. Make imports repeatable and keep the last valid data on failure. Browser wake-up yields transcript evidence. Use audio from an explicit submission for accent classification. Let users edit the transcript and dialect before asking. Prioritize explicit selection and allow `unknown` for weak or mixed evidence. Preserve facts, numbers, units, conditions and negation across the written answer and spoken script. Keep full text on speech failure and offer an explicit Mandarin playback option when supported.
4. **Harden recording and playback.** Expose clear and accessible recording, waiting, error and playback states. Support keyboard, touch, text entry, manual playback and stop. Release resources and ignore stale results on stop, navigation and new questions. Keep article narration and assistant playback mutually exclusive. Validate WAV chunk structure, size, duration, sample rate, channels and bit depth. Maintain compatibility with 12-second, 16 kHz mono PCM WAV. Evaluate AudioWorklet on real devices before replacing `ScriptProcessorNode`. Show text as soon as it is ready and measure the latency of each speech stage. Restrict provider audio URLs and redirects to provider-specific approved domains.
5. **Verify and deliver.** Run existing backend, frontend and browser tests. Add assertions for manual override, unknown and mixed speech, invalid WAV, denied permission, offline use, import failure, absent hardware, blocked autoplay, cancellation, navigation and multi-turn history. Use licensed human recordings and report sample counts, character error rate, domain-term accuracy, dialect confusion and abstention by variety. Have native speakers review spoken scripts and audio for intelligibility, naturalness, pronunciation and factual fidelity. Measure P50/P95 time to readable text and audible speech. Test desktop Chromium, iPhone Safari and the iPhone Douyin in-app browser. Label simulated, synthesized and real-device evidence separately. Deliver the coverage matrix, license ledger, import instructions, branch and change list, environment examples, test results and pending items. Provide bilingual project documentation. Leave merge and public release to the owner.

References: [Voice prototype](https://github.com/User1214ray/minbai-ai/blob/codex/voice-framework-dialect-replies/docs/VOICE-FRAMEWORK.md) · [Qwen ASR](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) · [Qwen Omni](https://help.aliyun.com/zh/model-studio/qwen-omni) · [Qwen3-TTS voices](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list)
