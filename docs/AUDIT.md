# 明白 AI 重建审查 / Rebuild audit

2026-12-01 · Phase 0

## 基线 / Baseline

旧版入口为 `web/src/App.jsx`。首页集成意图识别、文本文件、录音和跟进问题。另有简明阅读、逐步行动导航、词语解释、阅读偏好和隐私中心。React 18、Vite 5、React Router 6 提供前端。FastAPI 是本地后端。Qoder Sites 另有 Deno 函数，前端请求前缀随部署而变。无数据库、账号系统或个人资料 API。浏览器仅持久化阅读设置，会话存于内存。

The original React application has a unified assistant, speech input, text import, simplified reading, step navigation, word explanations, preferences and privacy controls. FastAPI serves local traffic. Sites uses a separate Deno implementation. There is no account database. Preferences use browser storage and conversation history uses memory.

2026-12-01 重新执行旧版测试，前端 32/32，Python 52/52。Python 有依赖弃用提示。历史报告记录 2026-11-30 发布了公开 Sites 版本。本次基线没有重新向公网提交用户数据。

The baseline ran 32 web and 52 Python tests successfully. Python dependencies issued deprecation warnings. Historical release evidence records a public Sites release on November 30.

## 复用与缺口 / Reuse and gaps

- 复用分段阅读、显式触发、模型可替换、服务端保管密钥与离线示例明确标识等做法。保留旧项目和工作区现有改动。 / Keep paragraph boundaries, explicit actions, configurable model providers, server-only secrets and clearly labelled local examples. Preserve the original project.
- 旧版读者需离开原文进入词语页面。旧代码没有随文卡或知乎回答适配器。 / Word lookup leaves the article. The original app lacks contextual cards and an official Zhihu answer adapter.
- 旧 FastAPI 和 Edge 重复实现路由。语音请求会整体读入内存，部分路由仅按当前输入判定敏感性，未覆盖历史上下文。新版使用单一后端、本地文本导入和请求字节上限。 / Legacy backends duplicate routing, buffer audio bodies and assess sensitivity on the current input in some routes. The new implementation uses one API, local text import and bounded requests.

## 架构与验收顺序 / Architecture and stage gates

新版独立于旧版部署。浏览器负责原文、段落、术语、选区、阅读设置、语音和清理。后端分别提供模型解释和可注入的知乎检索接口。在线解释与外部来源分别标注。

Deploy the rebuild independently. The browser owns the text, paragraphs, annotations, selection, display settings, speech and cleanup. Dedicated server endpoints handle explanations and source lookup.

| 阶段 / Stage | 验收 / Acceptance |
| --- | --- |
| 1 阅读 / Reading | 原文不丢字，首屏可读，少量术语标记，键盘、鼠标、触屏能打开并关闭卡片。 / Preserve text and verify sparse annotations and card dismissal on each input type. |
| 2 来源 / Sources | 核实公开官方资料；仅手动查询，验证来源、并发、超时与失败状态。 / Check official documentation, explicit lookup, link provenance, deduplication and failure states. |
| 3 理解 / Explanation | 选区、分层、因果、迁移与自然反馈经过接口测试。 / Exercise selection, depth, cause, analogies and feedback. |
| 4 无障碍 / Accessibility | 验证朗读入口、键盘焦点、窄屏、文章结构。 / Verify speech controls, focus, narrow screens and article structure. |
| 5 隐私 / Privacy | 本地打开文章不上传，清空后撤销当前阅读状态；接口约束输入与错误日志。 / Verify local import, cleanup, request bounds and privacy-safe errors. |
| 6 交付 / Delivery | 单测、桌面与触屏浏览器、生产构建、部署文档和演示路径。 / Run unit and browser tests, build for production, document deployment and the demo. |

主要风险为官方来源接口授权、移动端真实辅助技术差异、模型输出准确性、既有公开发布的赛事资格。 / Risks include official API authorization, device-specific assistive technology, model accuracy and the prior public release.
