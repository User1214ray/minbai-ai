# 阶段验收 / Stage acceptance

2026-12-01 · Windows · Node 22 · React/Vite · FastAPI · Chromium

| 阶段 / Phase | 变更与验证 / Changes and verification | 限制与下一步 / Limits and next step |
| --- | --- | --- |
| 0 审查 / Audit | 对照旧版 web、server、functions 和发布记录；旧前端 32 项、Python 52 项通过。 / Inspected source and prior release evidence; 84 legacy tests passed. See AUDIT.md. | 用独立目录重建。 / Build independently. |
| 1 阅读 / Reading | Editor、ArticleReader、concepts、workspace 保留原文与换行，稀疏标记，含上下文和例子。概念测试覆盖歧义、原文定义和去重。 / Preserve original text and verify sparse context-sensitive cards, term ambiguity and deduplication. | 本地词库覆盖有限；主动在线识别补充其他领域。 / The local vocabulary is selective. Optional online discovery expands coverage. |
| 2 知乎 / Sources | sources.py、SourcePanel 通过传输契约测试，覆盖时间戳、原链接、错误码、超时、空结果和并发去重。 / Contract tests cover authorization shape, links, errors, timeout, empty results and coalescing. | 无凭据，实际 API 返回 unavailable；下一步用官方授权验证原始回答。 / Live success awaits an authorized credential. |
| 3 理解 / Interpretation | PassageHelp、explanations、discovery 提供选区、分层、因果、类比和自然反馈。真实 DashScope 模型对合成的缓存段落返回解释，并从另一篇合成原文识别出“无损压缩”。 / Live model returned a contextual explanation and identified lossless compression in a separate synthetic passage. | 浏览器反馈链路使用测试替身。模型准确性取决于文章；继续真实用户使用评估。 / The feedback-path browser test uses a fixture. User studies and broader model evaluation remain open. |
| 4 无障碍 / Accessibility | article.css、studio.css、workspace 验证键盘打开、Escape 回焦、触摸打开和关闭、卡片限高、原文章节定位和设备语音选择。 / Tested keyboard return, touch dismissal, bounded cards, outline anchors and local voice selection. | 手机采用 Chromium 触屏模拟；真实读屏、真机及声音质量待验。 / Physical devices, screen readers and acoustic quality remain unverified. |
| 5 隐私 / Privacy | main.py 和本地编辑器验证输入与字节限制、失败结果、清理文章、无持久客户端存储及读文期间零 POST。 / Verify input and byte limits, cleanup, absence of persistent browser storage and no POST while reading. | 单进程内存限流；横向扩容前需要共享配额。 / Add shared limits before horizontal scaling. |
| 6 交付 / Delivery | 12 项新版前端、15 项新版后端单测全部通过。生产构建成功，JS 约 57.44 kB gzip。Chromium 在 1280、390、320 像素三种宽度通过阅读、导入和清理流程。本地测得含 networkidle 的首屏约 0.58–0.81 秒。 / Production build, unit suites and three viewport flows passed. Timing is a local smoke measurement with network idle. | Dockerfile 已提供，未运行 Docker 容器；公网部署、资格裁定和真实知乎成功查询仍待验。 / Docker configuration supplied. Container execution, public deployment, organizer eligibility and live Zhihu success remain open. |

测试入口 / Test entry points: web/tests/*.test.js, web/tests/browser.mjs, server/tests/. 全部命令见 README。 / Commands are in README.

语音识别、方言识别、独立账户、多用户云同步未纳入本次新版。 / The rebuild does not include speech recognition, dialect recognition, accounts or cloud synchronization.
