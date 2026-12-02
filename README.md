# 明白 AI · 阅读工作台 / Mingbai AI Reader

## [打开公网预览 / Open live demo](https://minbai-ai.onrender.com/)

一个从原文开始的认知辅助工具。粘贴文章或打开示例，在原文与简明版之间切换；点击难词查看结合语境的解释，或“再简单一点”；也可以按住麦克风说话，或圈选一张截图来提问。项目独立于上层目录的旧版。

A reading workspace built around the original text. Switch between the original and a plain-language version, open a term card in context, ask for a simpler explanation, or use the voice command and one confirmed screenshot. This rebuild runs separately from the legacy application.

## 阅读页语音问答 / Voice Q&A in the reader

阅读时可点右侧「问明白 AI」，手动开启语音唤醒，再说「明白 AI，给我解释一下缓存是什么意思」。上下滑动气泡可查看本次阅读的历史，追问时会使用最近四轮问答。设备语音可用时自动朗读，也可点「云端中文朗读」。切到后台、离开阅读页或收起助手会停止监听。

While reading, open the side assistant and enable voice wake-up. Say “明白 AI” followed by a question. Scroll through the bubbles for this reading session. Follow-ups use up to four previous exchanges. Listening stops when the page is hidden, you leave the article or you close the assistant.

「方言录音」支持阿里云 Qwen ASR 的普通话、粤语、四川话、闽南话和吴语识别。每次录音最长 12 秒，只有点「发送转写」才上传，确认转写后再提问。云端语音使用阿里云百炼配置，语音服务可通过 `READER_SPEECH_BASE_URL` 和 `READER_SPEECH_API_KEY` 单独配置。

气泡显示普通话文字，已确认的方言用于语音回答。/ Bubbles display written Mandarin and speak in the confirmed dialect. [语音框架 / Voice framework](docs/VOICE-FRAMEWORK.md)

Dialect recordings use Alibaba Cloud Qwen ASR for Mandarin, Cantonese, Sichuanese, Minnan and Wu. Each recording is at most 12 seconds and is sent only after selecting transcribe. You can edit its transcript and confirm the reply dialect before asking. Cloud speech uses Model Studio configuration and can be configured separately with the speech environment variables.

方言参考采用少量人工核对的释义提示，命中词条时，回答气泡的「查看来源」直接链接到词条。出处由应用提供。转写和朗读分别标注服务来源。/ A small reviewed glossary helps interpret dialect questions. Matched entries link to their sources under each answer. Speech providers are credited separately.

- 语音服务 / Speech services · [阿里云 Qwen ASR](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) · [阿里云 Qwen TTS](https://www.alibabacloud.com/help/en/model-studio/qwen-tts-api)
- 方言词条 / Dictionary entries · [粤典「乜嘢」](https://words.hk/zidin/%E4%B9%9C%E5%98%A2) · [教育部《臺灣台語常用詞辭典》「按怎」](https://sutian.moe.edu.tw/zh-hant/su/5022/) · [Wiktionary「啷個」](https://en.wiktionary.org/wiki/%E5%95%B7%E5%80%8B) · [Wiktionary「啥物事」](https://en.wiktionary.org/wiki/%E5%95%A5%E7%89%A9%E4%BA%8B)

## 本地运行 / Run locally

需要 Node 22、Python 3.11+。以下命令从 `reader-studio` 运行。前端生产构建由 FastAPI 同源提供。 / Run these commands from this directory with Node 22 and Python 3.11+. FastAPI serves the built app and API together.

```powershell
cd web
npm ci
npm run build:server
cd ../server
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python serve.py
```

`serve.py` 读取 `PORT` 环境变量（默认 8091）并绑定 `0.0.0.0`，适合容器和托管沙箱。`npm run build:server` 把前端构建到 `server/static`，由 FastAPI 同源提供；本地开发也可以保留 `npm run build` 输出到 `web/dist`。

Open [local workspace](http://127.0.0.1:8091). For hot reload, run `npm run dev` in `web`. Vite listens on port 5188 and proxies API calls.

## 服务端配置 / Server configuration

启动进程前设置环境变量。可参考 `server/.env.example`。使用本地服务端进程环境，或在容器运行时通过 `--env-file` 注入。浏览器使用同源相对路径。 / Set variables in the server process environment before startup, or pass a private env file to the container. The browser calls same-origin paths.

| 变量 / Variable | 用途 / Purpose |
| --- | --- |
| `READER_AI_BASE_URL` | 已授权的 OpenAI 兼容 HTTPS 服务根地址，含版本前缀。 / Authorized HTTPS base URL including the API version. |
| `READER_AI_MODEL` | 上述服务可用的模型名。 / A model available at that endpoint. |
| `READER_AI_API_KEY` | 上述服务的服务端密钥。 / A server-only credential for that endpoint. |
| `READER_VISION_MODEL` | 可选，用户确认后的截图解释所用视觉模型（如 `qwen3-vl-plus`）。留空则关闭截图理解。 / Optional vision model for one confirmed screenshot. |
| `READER_AI_CA_BUNDLE` | 可选，自定义 CA 证书路径。托管 Linux 默认优先系统证书库。 / Optional CA bundle override. |
| `ZHIHU_ACCESS_SECRET` | 知乎官方授权的黑客松开发凭据。留空时“知乎参考”显示未开启，其余功能不受影响。 / Official Zhihu hackathon developer credential. |

无密钥时可导入和阅读文章、打开内置概念卡、改变显示方式、查看文章结构。在线请求返回可见状态。 / Without credentials, local reading, built-in cards, display controls and document structure remain available.

知乎凭据填进 `server/.env` 后，用一条命令自检（凭据在输出中打码，只发一次 GET）：

```powershell
cd server
.\.venv\Scripts\python check_zhihu.py                 # 自查是否连通并返回可用回答
.\.venv\Scripts\python check_zhihu.py 如何高效阅读      # 指定查询词
```

After adding the Zhihu credential, verify it with `check_zhihu.py`; the script prints a masked key and one request result.

```sh
docker build -t mingbai-reader .
docker run --rm -p 127.0.0.1:8091:8091 --env-file ./server/.env mingbai-reader
```

公开部署需 HTTPS 反向代理。默认容器为单进程，无持久卷；多进程或多实例部署需要共享限流与缓存，代理环境应配置可信客户端地址。 / Public deployments need HTTPS. The default container uses one process and no persistent volume. Multiple instances need coordinated rate limits and caches and a trusted proxy configuration.

## 演示路线 / Demo

1. 打开开始页，粘贴一段原文或从 .txt 导入，也可以先“试读一篇示例”。 / Open the start page, paste or import an article, or try a sample.
2. 在“原文 / 简明版”之间切换。简明版按段落对齐，保留关键数字与条件，标注为 AI 整理。 / Switch between the original and the paragraph-aligned plain version.
3. 悬停或点按“缓存”，阅读文中含义，可“再简单一点”或“举个例子”。手机使用底部面板，关闭后回到原位置。 / Hover or tap the marked term, then ask for a simpler wording or an example.
4. 打开“阅读设置”：字号、行距、阅读底色（白色/米色/高对比）、专注阅读、阅读定位与朗读语速即时生效，只保存在本机。 / Reading settings apply immediately and stay on this device only.
5. 选中一句话，或用“语音与屏幕助手”说话、圈选截图提问。随时点“全部停止”释放麦克风、截图和朗读。 / Select text, or use the voice command and one confirmed screenshot, then stop everything at once.
6. 在概念卡中单独请求知乎资料，查看原始链接或服务状态。 / Request Zhihu material separately in a card and inspect the original links or service status.
7. 到“隐私与数据”清空本次阅读。 / Clear the session from the privacy dialog.

## 数据与架构 / Data and architecture

React 保存当前文章、选区和阅读状态。文件在浏览器解码，上限为 256 KiB、20,000 个 Unicode 码点。内置解释标注来源；主动请求模型时提交选区、局部上下文及可选领域。语音唤醒由浏览器处理，可能使用浏览器厂商的云端服务。主动提交的方言录音和云端朗读文本会发给阿里云；本站不存储音频和问答历史。截图只在用户点击确认后发送一次圈选区域，服务端不保存图片。

React holds the article and selection in memory. Local file import supports UTF-8 plain text up to 256 KiB and 20,000 Unicode code points. Explanation calls send bounded text and, for voice follow-ups, up to four earlier exchanges. Browser wake-up may use the browser vendor's speech service. Explicitly submitted dialect recordings or narration text go to Alibaba Cloud. This app does not store audio or conversation history. A screenshot is sent once, only after explicit confirmation, and is not stored.

FastAPI 分别提供解释、来源、指令和截图接口。解释没有服务端历史；来源模块只缓存公开查询结果。服务不提供用户资料或音频上传端点。 / FastAPI exposes explanation, source, command and screen endpoints. Explanations have no server history. The source adapter caches public lookup results. There is no profile store or audio upload endpoint.

## 测试 / Tests

```powershell
cd web
npm test
npm run build
cd ../server
.\.venv\Scripts\python -m pip install pytest
.\.venv\Scripts\python -m pytest -q
```

服务启动后，在 `web` 运行 `npx playwright install chromium` 和 `npm run test:browser`，再运行 `node tests/assist-browser.mjs` 验证语音指令、截图确认和全部停止，运行 `node tests/mascot3d.mjs` 验证 3D 形象的加载、动效、减少动效与降级。可用 `CHROMIUM_EXECUTABLE` 指向已安装的 Chromium，可用 `READER_TEST_URL` 指定测试服务。 / With the service running, run the browser suites in `web`. An installed Chromium executable or an alternative service URL can be supplied via the corresponding environment variable.

## 刘看山 3D 形象 / Mascot model

首页使用角色支线的骨骼模型 `web/public/models/liukanshan-rigged.glb`。每次进入首页，刘看山都会正面挥手。轻点会随机触发跳跃、献花、拥抱或点头安慰。每轮四种动作各出现一次。献花有 12 种花型、10 套配色；同一标签页内任意连续 100 次献花，花款各不相同。长按约 0.3 秒后左右拖动可转身，松手后保持朝向。减少动效时显示静态姿态，模型加载失败时显示海报。

The home page uses the rigged mascot from the character branch. It greets visitors on every entry. Tap for a jump, a flower, a hug or a comforting nod, in shuffled rounds of four. Twelve flower forms and ten palettes give a different bloom on every offer in any rolling hundred within the same tab. Hold for about 0.3 seconds and drag horizontally to turn. Releasing keeps the chosen direction. Reduced motion uses still poses, with a poster fallback if loading fails.

从原始模型重新生成骨骼与动画需要 Python、NumPy 和 Pillow。 / To rebuild the rig and animations from the original model, use Python with NumPy and Pillow.

```powershell
python docs/reference/mascot/build_character.py
```

[项目审查与计划 / Audit and plan](docs/AUDIT.md) · [知乎接入 / Zhihu integration](docs/ZHIHU.md) · [阶段验收 / Acceptance](docs/ACCEPTANCE.md) · [参赛资格 / Eligibility](docs/ELIGIBILITY.md)
