# 明白 AI · 阅读工作台 / Mingbai AI Reader

一个从原文开始的认知辅助工具。粘贴文章或打开示例，按自己的需要查看术语、阅读段落、请求例子或换一种解释；也可以按住麦克风说话，或圈选一张截图来提问。项目独立于上层目录的旧版。

A reading workspace built around the original text. Open an article, inspect a concept in context, or ask for a different explanation. The Web build also accepts a spoken command and one user-approved screenshot. This rebuild runs separately from the legacy application.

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
| `ZHIHU_ACCESS_SECRET` | 知乎官方授权的黑客松开发凭据。 / Official Zhihu hackathon developer credential. |

无密钥时可导入和阅读文章、打开内置概念卡、改变显示方式、查看文章结构。在线请求返回可见状态。 / Without credentials, local reading, built-in cards, display controls and document structure remain available.

```sh
docker build -t mingbai-reader .
docker run --rm -p 127.0.0.1:8091:8091 --env-file ./server/.env mingbai-reader
```

公开部署需 HTTPS 反向代理。默认容器为单进程，无持久卷；多进程或多实例部署需要共享限流与缓存，代理环境应配置可信客户端地址。 / Public deployments need HTTPS. The default container uses one process and no persistent volume. Multiple instances need coordinated rate limits and caches and a trusted proxy configuration.

## 演示路线 / Demo

1. 打开首篇示例。悬停或点按“缓存”，阅读文中含义，再关闭卡片继续阅读。 / Open the cache article, inspect the marked term and return to the same passage.
2. 选中一句话，或用键盘打开段落解释。选择因果、原理或举例。点击请求后才发送片段。 / Select text or use the keyboard-accessible paragraph action, pick a mode, then explicitly request an explanation.
3. 在解释下选择“还不明白”或“需要举例”。尝试“用熟悉的领域解释”，输入一个熟悉领域，查看映射及其边界。 / Use natural feedback, or supply a familiar domain to explore an analogy and its limits.
4. 在概念卡中单独请求知乎资料，查看原始链接或服务状态。 / Request Zhihu material separately in a card and inspect the original links or service status.
5. 选中一段话后打开“语音与屏幕助手”，说“举个例子”或“用烹饪来解释”。也可以共享屏幕取一帧或导入截图，圈选区域、确认后请求解释，再朗读回答。随时点“全部停止”释放麦克风、截图和朗读。 / Select a passage, then use the assistant with a spoken command or one confirmed screenshot, and read the answer aloud.
6. 导入自己的 .txt，调整字号、行距、对比度，展开文章结构图。到“隐私与数据”清空本次阅读。 / Import a text file, adjust the display, explore the article tree and clear the session from the privacy dialog.

## 数据与架构 / Data and architecture

React 保存当前文章、选区和阅读状态。文件在浏览器解码，上限为 256 KiB、20,000 个 Unicode 码点。内置解释标注来源；主动请求模型时提交选区、局部上下文及可选领域。浏览器本地语音可用时才朗读。语音识别由浏览器提供，可能使用浏览器厂商的云端服务；本站不接收音频上传。截图只在用户点击确认后发送一次圈选区域，服务端不保存图片。

React holds the article and selection in memory. Local file import supports UTF-8 plain text up to 256 KiB and 20,000 Unicode code points. Explicit model calls send only the selected text, its bounded context and optional domain. Speech recognition is supplied by the browser and may use its vendor's cloud service; this service accepts no audio upload. A screenshot is sent once, only after explicit confirmation, and is not stored.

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

服务启动后，在 `web` 运行 `npx playwright install chromium` 和 `npm run test:browser`，再运行 `node tests/assist-browser.mjs` 验证语音指令、截图确认和全部停止。可用 `CHROMIUM_EXECUTABLE` 指向已安装的 Chromium，可用 `READER_TEST_URL` 指定测试服务。 / With the service running, run the browser suites in `web`. An installed Chromium executable or an alternative service URL can be supplied via the corresponding environment variable.

[项目审查与计划 / Audit and plan](docs/AUDIT.md) · [知乎接入 / Zhihu integration](docs/ZHIHU.md) · [阶段验收 / Acceptance](docs/ACCEPTANCE.md) · [参赛资格 / Eligibility](docs/ELIGIBILITY.md)
