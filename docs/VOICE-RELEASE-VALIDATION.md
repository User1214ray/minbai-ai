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
