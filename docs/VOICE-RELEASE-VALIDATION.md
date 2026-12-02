# 语音框架发布验收 / Voice framework release validation

验证日期 / Verified on 2026-12-02 (Asia/Shanghai).

发布版修复了圈画回答缺少来源列表、方言转写未进入确认面板，以及开始云端播报时未释放活跃录音的问题。Docker 镜像加入运行时方言数据。 / Release fixes cover missing sources on screen replies, the transcript-confirmation panel, and stopping active recording when cloud playback starts. The Docker image includes the dialect data needed at runtime.

## 自动回归 / Automated regression

- 后端 68 项、前端 30 项、服务端静态资产生产构建通过。 / 68 backend tests, 30 frontend tests, and the production static-assets build passed.
- 语音浏览器回归覆盖唤醒确认、文字历史、录音手选、云端朗读、停止、取消迟到响应、换文章、失败降级、断网、无麦克风、键盘和模拟自动播放拦截。 / Browser voice regression covers wake confirmation, history, manual selection, cloud playback, stop, stale-response cancellation, article changes, fallback, offline, missing microphone, keyboard, and simulated autoplay denial.
- 核心阅读、助手、圈画、无障碍和 3D 回归通过。圈画另在桌面 WebKit 通过。 / Core reading, assistant, annotation, accessibility and 3D suites passed. Annotation also passed in desktop WebKit.

## 真人小样本 / Human-sample smoke test

使用本地清单已登记的公开真人样本，核对 SHA-256 后转为 16 kHz 单声道 PCM WAV，通过本地应用的 `/api/v1/reading-speech/transcribe` 调用真实百炼服务。每个地区仅一条。CER 对原始参考转写和模型转写做 Unicode NFKC、大小写统一及标点空白过滤。保留简繁和正字法原样。专有词用对应样本中的精确子串匹配，仅上海话样本预先指定「银行」「保本」「保息」。

Public human recordings were checked against manifest SHA-256 hashes, converted to 16 kHz mono PCM WAV, and sent to the live Model Studio provider through the local app's transcription endpoint. One sample per variety. CER uses Unicode NFKC plus case folding and removal of whitespace/punctuation, preserving script and orthography. Only the Shanghainese sample had predefined exact-match terms.

| 地区与来源 / Variety and source | 字符编辑数 / CER | 专有词 / Terms | 自动方言 / Auto dialect |
| --- | --- | --- | --- |
| 四川话 / Sichuanese · WSC-Eval (Apache-2.0) | 1/5 · 20.0% | — | `unknown` |
| 上海话 / Shanghainese · WenetSpeech-Wu speaker prompt (Apache-2.0) | 5/24 · 20.8% | 3/3 | `wuu`, audio |
| 台湾台语 / Taiwanese Hokkien · Taiwan ADI test split (TRAIL-D) | 3/4 · 75.0% | — | `unknown` |

总计 9/33 字符编辑（27.3%），1/3 正确分类，2/3 拒判，0/3 被分到错误的已知方言。未测普通话、粤语、混说、年龄组和背景噪声。单条样本不能代表地区准确率。粤语现有资料为 CC BY-NC 4.0，录音超过 12 秒，本轮未发送。仓库只保存汇总和引用。

Totals: 9 edits / 33 characters (27.3%), 1/3 correct, 2/3 abstained, 0/3 assigned the wrong known variety. Mandarin, Cantonese, mixed speech, age groups and noise were outside this run. Single samples do not establish variety-level accuracy. The available Cantonese recording exceeds 12 seconds and carries a CC BY-NC 4.0 license. This run did not send it. Only aggregates and citations are archived.

来源 / Sources · [WSC-Eval](https://huggingface.co/datasets/ASLP-lab/WSC-Eval) · [WenetSpeech-Wu](https://github.com/ASLP-lab/WenetSpeech-Wu-Repo) · [Taiwan ADI](https://huggingface.co/datasets/adi-gov-tw/Taiwan-Tongues-ASR-CE-dataset-hokkien) · [TRAIL-D](https://github.com/adi-gov-tw/Taiwan-Tongues-ASR-CE/blob/main/LICENSE) · [WSYue-ASR-eval](https://huggingface.co/datasets/ASLP-lab/WSYue-ASR-eval)

## 音色与设备 / Voices and devices

- 对五种系统音色发起真实 API 请求并下载结果。Cherry、Rocky、Eric、Roy、Jada 均返回音频。并行请求中粤语和四川话遇到供应商限流，改为串行后两种均返回。母语者听审、口语稿自然度和关键信息保真保持待验。 / All five catalog voices returned downloadable audio. Cantonese and Sichuanese were rate-limited in parallel and succeeded sequentially. Native-listener review, naturalness and factual fidelity remain pending.
- Windows 桌面使用 Microsoft Edge 158 验证虚拟麦克风和本机实体麦克风。真实浏览器 AudioWorklet 输出 16 kHz 单声道 16 位 PCM，保存后音轨状态为 ended。测试音频只在本机内存处理。 / Windows Microsoft Edge 158 ran the native AudioWorklet with virtual and physical microphones. Both produced 16 kHz mono 16-bit PCM and ended their microphone tracks. Audio stayed in local memory.
- 本机浏览器的触屏视口、WebKit 引擎与键盘回归用于验证交互。iPhone Safari、iPhone 抖音内置浏览器、VoiceOver/NVDA 的实际播报和段落续读真机验证待验。 / Local touch viewports, WebKit and keyboard regression cover browser interactions. Physical iPhone Safari and Douyin, real VoiceOver/NVDA announcements, and on-device paragraph resume remain pending.

## 供应商条款 / Provider terms

- 百炼公开隐私说明称，调用产生的数据按法规要求存储。服务协议 §§6.2.1–6.2.8 说明客户数据权利、个人信息的处理授权、未经授权不以对话数据训练，以及服务终止后按具体产品条款确定删除缓冲期。协议另列部分套餐对调用数据的使用授权。公开条款没有给当前语音 API 原始录音一个可核验的固定保留天数。 / Public privacy guidance says call-generated data is stored as required by law. Agreement §§6.2.1–6.2.8 cover customer data rights, authorization for personal-information processing, dialogue training with authorization, and product-specific deletion grace periods. Separate plan provisions may authorize use of call data. A fixed retention period for original audio on the configured speech API was not established.
- §9.6.1 对输出准确性无保证。API 文档列支持范围和音色，未给本项目方言 CER 或混淆率承诺。复刻帮助页说明复刻音色默认长期有效，可更新或删除音色。§6.2 要求对上传数据拥有合法权利。本次只调用系统音色，未上传音色复刻参考录音。 / §9.6.1 disclaims accuracy guarantees. Model docs list supported features and voices without a project-specific CER or confusion guarantee. The cloning guide describes long-lived voice objects with update/delete controls. §6.2 requires lawful rights to uploaded data. This run used catalog voices only.

来源 / Sources · [百炼隐私说明 / Privacy notice](https://help.aliyun.com/zh/model-studio/privacy-notice) · [百炼服务协议 / Agreement](https://terms.alicdn.com/legal-agreement/terms/common_platform_service/20230728213935489/20230728213935489.html) · [音色复刻 / Voice cloning](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-cloning)

## 补充验证 / Follow-up checks

- **四川话**。从 WSC-Eval Easy 固定版本的参考转写顺序中取 8 条新录音，每条至少 8 个归一化字符，录音 ID 的第二字段各不相同。转为 16 kHz 单声道 PCM，逐条调用与线上相同的语音转写逻辑。8/8 返回转写，CER **11.9%（16/134）**。音频方言判断 4 条四川话、4 条普通话、0 条拒判。此批没有预先标注专有词，专有词准确率不计。/ Eight new WSC-Eval Easy clips from the pinned reference order, each with at least eight normalized characters and a different second identifier field. All returned transcripts. CER was **11.9% (16/134)**. Audio identification returned Sichuanese for four and Mandarin for four, with no abstentions. No term accuracy was measured for this batch. [WSC-Eval 固定版本 / Pinned revision](https://huggingface.co/datasets/ASLP-lab/WSC-Eval/tree/ed17d0cf87ac1bba1ed0290dfee02d460bfc8bbb)
- **公网桌面无障碍结构**。Windows Chromium 实测用键盘打开和收起助手、焦点返回入口、具名提问和录音控件、回答日志与朗读按钮进入无障碍树。实际读屏播报仍需辅助技术实测。/ Public Windows Chromium confirmed keyboard open and close, focus return, and the accessible names and roles of question, recording, log and playback controls. Actual speech output still needs assistive-technology testing.
- **听审素材**。公网成功生成普通话、粤语、四川话、台湾台语和上海话五段音频，WAV 格式和时长均已检查。母语听审待填。/ Five public-service WAV clips were generated and validated for format and duration. Native ratings are pending.
- **录音留存**。ASR 文档的临时链接有效期描述的是链接可访问时长。当前产品调用的原始录音及备份保存天数仍需阿里云按账号套餐与地区书面确认。/ ASR temporary URL expiry describes link availability. Raw-audio and backup retention still require written confirmation for the configured account plan and region. [ASR 文档 / API reference](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference)
- **客家话试验**。取台湾数位产业署客语测试集固定版本中的前四条合规音频，通过本地服务调用与公网相同的语音流程。四条都判为粤语，其中三条采用 ASR 标签，一条由音频分类给出。转写录得 70 次字符编辑、82 个参考字符（CER 85.4%），保留简繁及正字法差异。直接把同四条 WAV 送给 Qwen3-Omni-Flash，并在试验提示词中增加客家话标签，结果为两条客家话、两条粤语。一条合成粤语对照正确。此试验尚未覆盖用户所在地区，未改线上分类配置。 / Four eligible Hakka test clips all returned Cantonese through the current app pipeline. Three used the ASR tag and one used the audio classifier. Transcription yielded 70 edits over 82 reference characters (85.4% CER), retaining orthographic and script differences. Direct Qwen3-Omni-Flash input with an experimental Hakka label returned Hakka for two and Cantonese for two. One synthetic Cantonese control was correct. The user's regional variety is unverified and production classification was unchanged. [客语测试集 / Hakka test set](https://huggingface.co/datasets/adi-gov-tw/Taiwan-Tongues-ASR-CE-dataset-hakka/tree/f0bf7332be464f875664b818386c2c30c145d21f)
- **原声提问试用**。本地新接口直接向 Omni 发送单轮 WAV。一条手选粤语的合成提问通过。以韶关提示发送四条台湾客语语料的问句候选，其中三条返回待确认的文字，但有关键意思偏差，另外一条拒答。使用的是跨地区检验，韶关真人问答准确率和同方言播报仍待验。所有自动识别和韶关试用输入需确认。 / The local direct-question endpoint sent each WAV to Omni. One explicit Cantonese synthetic question passed. Four Taiwanese Hakka utterances tested with the Shaoguan hint produced three editable but materially inaccurate interpretations and one refusal. This cross-region check does not establish Shaoguan accuracy or matched speech output. Automatic and experimental Shaoguan input require review.
