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
| 6 交付 / Delivery | 16 项新版前端、20 项新版后端单测全部通过。生产构建成功。Chromium 在 1280、390、320 像素三种宽度通过阅读、导入和清理流程。本地测得含 networkidle 的首屏约 0.55–0.77 秒。 / Production build, unit suites and three viewport flows passed. Timing is a local smoke measurement with network idle. | Docker 容器未运行；真实知乎成功查询仍待授权。 / Docker container not exercised. Live Zhihu success awaits authorization. |
| 7 语音与屏幕 Phase 1/2 / Voice and screen | 新增 `GET /api/v1/capabilities`、`POST /api/v1/commands`、`POST /api/v1/screen/interpret`。指令只做有界意图解析，选区缺失时返回 ask_selection；截图校验 PNG/JPEG 签名与 2 MB 上限，只在用户确认后单次发送。Web 面板提供浏览器语音识别、屏幕取一帧或导入截图、拖动圈选、回答朗读和“全部停止”，页面隐藏即释放麦克风与截图。真实 qwen-plus 完成“用烹饪解释缓存”的类比；真实 qwen3-vl-plus 对 1280×900 截图返回带原文摘录和不确定项的解释。 / Commands, bounded screen interpretation, consent, teardown and live model checks. | 浏览器语音识别在无语音服务的环境不可用，需退回文字指令；未上传音频。原生 Windows/macOS/Android/iOS、真机权限、中文唤醒、OCR 专项、能耗与时延均未实现或未测。 / Browser speech may be unavailable; no audio upload. Native apps, wake word, OCR benchmarks and device power tests remain open. |
| 8 UI/UX 改版 / Redesign | 按需求文档实现知乎蓝白主题（#1772F6/#EAF1FF/#F7F8FA 变量）、开始页（刘看山透明底抠图 + 主输入 + 示例）、原文/简明版分段切换（新增 `POST /api/simplify`，按段落对齐、真实 qwen-plus 验证）、桌面 400ms 悬停卡片与移动底部面板（内容顺序：标题+朗读、通俗解释、在这篇文章里、举例、再简单一点、知乎参考）、阅读设置（字号预设/滑块/步进、行距、米色/高对比底色、专注阅读、阅读定位、语速）、移动底部工具栏、词语提示开关。18 项前端、23 项后端单测；本地与公网 1280/390/320 浏览器验收全通过；程序化布局检查（无横向溢出、卡片在视口内、素材加载成功）。绿幕素材抠图无绿边。 / Full palette, start page, simplify toggle with real model, hover card and mobile sheet, settings and toolbar. | 知乎参考仍显示“未配置授权”；示例为合成文本；3D 形象为候选（GLB 已生成），动态版待确认后开发。 / Zhihu references await authorization; 3D mascot is a pending candidate for the dynamic version. |

测试入口 / Test entry points: web/tests/*.test.js, web/tests/browser.mjs, web/tests/assist-browser.mjs, server/tests/. 全部命令见 README。 / Commands are in README.

公网地址 / Public link: https://mingbai-reader.app.workbuddy.host/?sharecode=G645J5DXFH （匿名可读；未登录朋友可直接试用）。语音识别能力取决于访问者的浏览器。 / Anonymous access verified.

原生客户端、方言识别、独立账户、多用户云同步未纳入本次交付。 / Native clients, dialect recognition, accounts and cloud synchronization are not included.
