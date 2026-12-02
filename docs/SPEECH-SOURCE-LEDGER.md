# 语音来源与授权台账 / Speech source and licence ledger

生成自 `server/data/speech_sources.json`（2026-12-02，`reuse` 取值见文件头）。重跑 `cd server && .venv/Scripts/python tools/report.py`。台账把词条、录音语料、发音标注、ASR 模型、方言判断模型和 TTS 音色分别登记；供应商模型只按服务协议调用，不复制其资料。

Generated from `server/data/speech_sources.json` (2026-12-02; see the file header for `reuse` values). Re-run `cd server && .venv/Scripts/python tools/report.py`. Lexicon entries, recordings, pronunciation labels, ASR, dialect identification and TTS voices are catalogued separately; provider models are called under their service terms, not mirrored.

<!-- 自动生成 / generated from speech_sources.json -->

| ID | 类型 | 机构 | 资源 / 模型 | 链接 | 版本 / 访问日期 | 覆盖 | 授权与再利用 | 状态 |
|---|---|---|---|---|---|---|---|---|
| `qwen3-asr-flash` | asr-model | 阿里云 / Alibaba Cloud | 百炼 Qwen3-ASR-Flash 语音识别 | [原文](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) | qwen3-asr-flash / 2026-12-02 | 供应商声明的语言范围见文档；本项目只验证普通话与粤语 | 阿里云百炼服务协议；api-contract | prototype |
| `qwen3-omni-flash` | dialect-id-model | 阿里云 / Alibaba Cloud | 百炼 Qwen3-Omni-Flash 多模态理解 | [原文](https://help.aliyun.com/zh/model-studio/qwen-omni) | qwen3-omni-flash / 2026-12-02 | 供应商未声明方言识别指标；本项目按音频粗分方言 | 阿里云百炼服务协议；api-contract | prototype |
| `qwen3-tts-flash` | tts-model | 阿里云 / Alibaba Cloud | 百炼 Qwen3-TTS-Flash 语音合成及音色列表 | [原文](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list) | qwen3-tts-flash / 2026-12-02 | Cherry / Rocky / Eric / Roy / Jada 五个音色 | 阿里云百炼服务协议；api-contract | prototype |
| `words.hk` | lexicon | 粤典 words.hk | 粤典：粤语词典 | [原文](https://words.hk/zidin/) | 在线版 / 2026-12-02 | 粤语 | 授权条款待核实，再利用授权未确认；link-only | link-only |
| `sutian.moe.edu.tw` | lexicon | 中国台湾地区教育事务主管部门 | 《臺灣台語常用詞辭典》 | [原文](https://sutian.moe.edu.tw/zh-hant/) | 在线版 / 2026-12-02 | 台湾话（闽南语泉漳片） | 政府资料开放授权条款，适用范围待核实；link-only | link-only |
| `wiktionary` | lexicon | 维基媒体基金会 / Wikimedia Foundation | Wiktionary 英语版汉语词条 | [原文](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) | 在线版 / 2026-12-02 | 四川话、北部吴语等 | CC BY-SA 4.0（文本）；link-only | link-only |
| `human-recordings` | recordings | 本项目 | 真人方言语料 | 无 / none | 尚未采集 / 2026-12-02 | 无 | 每段录音须有说话人签署的授权；by-permission | not-available |
| `pronunciation-labels` | pronunciation | 本项目 | 发音标注 | 无 / none | 尚未接入 / 2026-12-02 | 无 | 待定；by-permission | not-available |

## 使用规则 / Rules

1. **词条 / Lexicon.** 本仓库只保留自写短释与原始链接；词典原文、例句和音频一律不镜像。词条提示只作为应用侧理解线索，训练来源以供应商证据为准。/ Only project-written short glosses and original links are kept. No dictionary text, examples or audio are mirrored. Cue words are application-side evidence only, never a training source.
2. **真人人声 / Human voices.** 目前没有真人录音或克隆音色。任何录音语料或声音复刻必须先取得说话人书面授权，注明地区变体、用途、保存期限和撤回方式；未取得授权的资料只留引用链接。/ No human recordings or cloned voices exist. Signed consent must specify variety, purpose, retention and withdrawal before any recording or cloning; otherwise link only.
3. **云端服务 / Cloud services.** 密钥仅通过 `READER_SPEECH_BASE_URL` / `READER_SPEECH_API_KEY` 环境变量提供，本地 `server/.env` 不入 git。日志和仓库只保留脱敏样例与汇总指标。/ Credentials come only from the environment variables; local `.env` is git-ignored. Repo and logs contain only redacted samples and aggregate metrics.
4. **音频域名 / Audio hosts.** 服务端只接受供应商结果域名 `dashscope-result-*.oss-*.aliyuncs.com` 并升级为 https；下载时每一跳重定向都重新校验白名单。/ Only provider result hosts are accepted and upgraded to https; every redirect hop is revalidated.

## 文档核查记录 / Documentation checks

2026-12-02 直接从官方页面抓取并复核：

- [Qwen ASR API](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference)：`zh`：中文（普通话、四川话、闽南语、吴语）；`yue`：粤语；OpenAI 兼容模式地域为华北2（北京）与新加坡；端点示例 `https://{WorkspaceId}.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions`。
- [Qwen Omni](https://help.aliyun.com/zh/model-studio/qwen-omni)：方言列表“四川话、上海话、粤语、闽南语、陕西话、南京话、天津话、北京话”；Base64 编码后 <10MB；仅支持流式输出；地域为北京、新加坡。
- [Qwen3-TTS 音色列表](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list)（页面更新 2026-11-30）：五个原型音色的方言标签逐行核对一致；`language_type` 默认 `Auto`，文本上限 600 字符；音频 URL 有效期 24 小时。

后续已核对百炼公开协议与复刻帮助。当前语音 API 的原始录音保留天数、方言准确率承诺及具体复刻授权仍待取得证据。/ The public agreement and cloning guide were reviewed. Raw-audio retention for the configured API, dialect accuracy commitments and specific cloning rights remain unverified. [验收记录 / Validation record](VOICE-RELEASE-VALIDATION.md)
