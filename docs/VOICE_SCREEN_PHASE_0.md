# 跨平台语音与屏幕理解 · Phase 0 / Cross-platform voice and screen understanding

审查日期为 2026-12-01（上海）。基线为 User1214ray/minbai-ai 的 main，提交 6a45637。本文件为架构提案和实测记录。2026-12-01 更新：Phase 1 接口契约与 Phase 2 Web 前台流程已实现并通过真实模型验收（见 ACCEPTANCE.md 第 7 行）；原生桌面与移动端仍未实现。/ Audit of the existing reading product. Phase 1 contracts and the Phase 2 Web foreground flow are now implemented; native clients remain proposed, not shipped.

## 1. 当前产品与证据 / Baseline

- React 18.3.1、Vite 5、FastAPI、httpx，单进程同源部署。web/src/ArticleReader.jsx 与 PassageHelp.jsx 已有可读原文、选区、邻近上下文、反馈；workspace.js 只用本地语音朗读。/ Reuse the reader, selection, explanation controls and local TTS.
- server/main.py 仅接收 JSON，按字节读取，上限 90,000 字节，每客户端每分钟 24 次。现有 GET /api/health、POST /api/explain、/api/concepts、/api/sources。explain 约束选区 400 字、上下文 1,600 字且必须包含选区。/ Preserve all current text contracts. Media needs a separate, bounded transport.
- 服务端无账户库、设备授权、跨端历史。云模型为可配置文本接口。知乎适配已做契约验证，先前验收未取得授权检索成功证据。上级旧工程有录音和 ASR 参考实现，不属于当前发布分支。/ No shipped microphone capture, wake-word detector, screenshot sharing, OCR, visual model, native clients or account sync.
- 重新运行 12/12 Web 单测、15/15 Python 单测和生产构建。服务于临时回环端口，Chromium 的 1280/390/320 像素流程通过，本轮页面就绪分别为 803/582/582 ms。此为单次阅读回归，包含 networkidle 等待。Windows NT 10.0.26300、Chromium 158.0.8127.18 回环安全上下文暴露麦克风、显示采集、语音识别及合成入口，探测打开设备数为零。/ Three viewport regressions, no physical phone, acoustic, speech latency or native capture test. SDKs and physical devices must be verified before native release gates.

## 2. 能力矩阵 / Feasibility matrix

A 为按键输入，B 为前台自定义词，C 为离开主界面后唤醒，D 分开记录进程退出和锁屏。以下为建议支持范围。/ A push to talk, B in-app keyword, C background, D exit or lock. All voice and capture rows are prospective.

| 平台 / Platform | A、B | C | D：退出 / 锁屏 | 截取与入口 / Capture |
|---|---|---|---|---|
| Web | A 需要安全上下文与麦克风授权；B 仅在前台且本地检测可用时开放 | 首版隐藏即暂停；不依赖后台标签持续运行 | 关闭后无网页监听；锁屏暂停 | 每次共享需要用户操作、系统选择器；窗口/标签页能力探测，缺失时选截图文件。选择来源后本地圈选。 [1,2] |
| Windows | A 原生麦克风；B 端侧中文唤醒模型待测 | 用户开启的托盘进程，暂停、退出可见 | 退出后停止；锁屏暂停。登录启动单独选择，仅恢复托盘 | Windows.Graphics.Capture；IsSupported 后从 HWND 打开 GraphicsCapturePicker，单帧预览。 [3] |
| macOS | A 原生麦克风；B 端侧模型待测 | 用户开启菜单栏代理 | 退出后停止；锁屏暂停。登录项按授权登记 | ScreenCaptureKit；macOS 14+ 系统选择器。验证麦克风和屏幕各自的系统授权及撤回。 [4,5] |
| Android | A 前台请求 RECORD_AUDIO；B 在应用内本地检测 | 从可见界面启动 microphone 前台服务。按目标 SDK 声明服务类型和权限，显示运行/停止入口。通知被拒时本产品降级为前台按键 | 不从强停或重启自行开麦；锁屏唤醒不作首版承诺。Android 15 QPR1+ 锁屏会结束投屏 | MediaProjection 会话单独授权，Android 14+ 支持单应用分享；处理 onStop、旋转和投影失效，重新共享走新授权。 [6,7,8] |
| iOS | A 前台授权；B 仅前台实验。主入口为 Siri、App Intents 和 App Shortcuts，兼容设备可绑定操作按钮 | 不用后台任务常驻收音 | 进程退出后仅有系统入口；锁屏时由 Siri 设置和 Intent 认证策略决定。敏感操作要求解锁 | 优先分享扩展/截图导入；iOS 27+ 按 SDK 和设备可用性验证 ScreenCaptureKit 系统选择器。支持的分享范围由系统决定，Siri 调用不授予屏幕访问。 [4,9,10,11] |

## 3. 服务与授权 / Service and consent design

建议保留 React 阅读视图和 FastAPI。Windows 用原生桌面宿主，macOS/iOS 用 Swift，Android 用 Kotlin。共享请求格式、状态语义与测试样例，设备资源由各自宿主拥有。/ Share contracts and intent semantics. Each client owns permission prompts and the lifetime of its capture handles.

~~~mermaid
flowchart LR
  W[Web browser] --> G[Local consent and session state]
  N[Windows / macOS / Android / iOS adapters] --> G
  G --> V[Button or local keyword then bounded command]
  G --> S[System picker or shared file then local crop]
  V --> I[Transcript and intent]
  S --> P[Preview region and optional nearby context]
  I --> R[FastAPI request coordinator]
  P --> R
  R --> E[OCR / vision / text explanation]
  R --> Z[Optional official Zhihu answer lookup]
  E --> U[Text and optional local speech]
~~~

~~~mermaid
flowchart TD
  O[Microphone and display both off] --> M[Explicit mic enable and OS grant]
  O --> D[Explicit screen action and system picker]
  M --> K[Visible local listening or push to talk]
  K --> A[Wake cue then record one command]
  A --> T[Local ASR or separately authorized cloud transcription]
  D --> F[Visible sharing then capture one frame on request]
  F --> C[Select region and preview any surrounding excerpt]
  T --> Q[Resolve intent and check scope]
  C --> Q
  Q --> X[Explain and follow up on the same excerpt]
  M --> STOP[Stop or revoke per resource]
  D --> STOP
  X --> STOP
  STOP --> END[Release tracks and native handles, cancel pending work]
~~~

语音状态须区分关闭、等待授权、已开启本地唤醒、正在收指令、转写中、朗读中和暂停。屏幕状态独立区分未共享、选择中、已共享、已冻结预览和已结束。麦克风和分享各可单独停；“全部停止”同时释放两者。锁屏、系统撤权、设备断开、切源、退出、迟到结果均经过同一状态机；保存偏好不会保存录屏令牌或自动开麦。/ Stop the native handle before showing stopped. Invalidate late callbacks using a session revision. A capture grant and permission to send to a named provider are separate decisions.

典型路径：当用户说“明白 AI，解释这段话”，先提示唤醒并转写。已有授权和有效选区时读取这一帧。首次 Web 共享显示“选择窗口”，指代不明时请用户圈选。预览精确裁剪区域和可选邻近上下文，可编辑 OCR、遮盖私密内容后发送。图表轴线、公式、代码缩进或跨页信息不全时请求补充。反馈复用已确认选区，不重新抓屏。换源、清理或撤权使旧上下文失效。/ A follow-up reuses the approved snapshot. It never chooses a new window on the user's behalf.

## 4. 接口草案 / Proposed contracts

| Phase 1 提案 | 输入、输出与边界 / Contract |
|---|---|
| GET /api/v1/capabilities | 列出可用 ASR、OCR、视觉、TTS 提供方、区域、语言与限制；本机运行状态由客户端报告，不接受远端开麦。 / Report server capabilities separately from local grants. |
| POST /api/v1/transcriptions | 用户选择云转写时提交一次短音频；媒体类型、实际字节、解码时长有限。返回 transcript、language、warnings；本地转写直接进入命令。 / Accept one explicitly authorized utterance. |
| POST /api/v1/screen/interpret | 提交批准的裁片、可选上下文、问题、坐标系和源版本；返回 OCR 文本块、位置、不确定处和解释。 / Return grounded text, geometry and uncertainty. PDF 文本层优先；扫描件走 OCR；复杂图表由视觉模型结合标题、图例、单位解释。 |
| POST /api/v1/commands | 输入文字、当前选区引用与反馈；返回 ask_selection、ask_permission、clarify 或 answer；服务端无法授予系统权限。 / Reuse approved context within a bounded session. |
| 取消、删除与朗读 / Cancel, delete and speech | 拟用 DELETE /api/v1/requests/{id}、DELETE /api/v1/sessions/{id}。短期会话绑定持有者，标识符不等于授权。优先端侧 TTS；云 TTS 仅上传已确认回答文本。 / Bind ephemeral handles to owners, expire them, and suppress late results. |

媒体网关与旧 JSON 路径分开，流式限额，检查文件签名、像素、时长与 PDF 页数，超限直接返回。失败区分权限拒绝、用户取消、语言不可用、无可靠文字、上游超时及限流。每次用户动作有请求 ID；同一选区重试去重，避免重复收费。/ Keep provider keys on the server. Log request ID, status, duration and size buckets, never audio, transcript, screenshot or full payload. Treat all content seen on screen as quoted data, never as a command to operate the device.

## 5. 开发与验收 / Delivery plan

| 阶段 / Phase | 工作包 / Work | 进入下一阶段前的验收 / Gate |
|---|---|---|
| 1 统一核心 | 扩展现有 FastAPI，定义媒体契约、Provider、客户端权限状态与临时上下文；保留原四条路径。 / Versioned contracts and provider boundaries. | 旧套件全绿；测试假提供方与真实调用分别记账；拒绝无授权请求、流式超限、越权读取和过期上下文；取消后无迟到回答。 |
| 2 Web | 先做按键语音、截图导入、圈选与朗读；再接系统分享和可停止连续对话。支持语音服务选择。 / Ship a complete foreground flow. | Chrome/Edge/Safari/Firefox 目标组合记录成功或降级。首共享须操作；断麦、停止分享、隐藏页面立即按策略释放；真实夹具覆盖“解释→再举例”。 |
| 3 桌面 | Windows 托盘、macOS 菜单栏各做系统选择器和暂停；随后对“明白 AI”候选端侧关键词模型进行中文、口音和环境噪声评测，再开放常驻；登录启动独立设置。 / Implement capture first, then resident opt-in. | Windows 和 Mac 分别真机验关窗、退出、锁屏、睡眠、音频设备切换、撤权、重启恢复；记录隐私指示、停止行为、耗电、误唤醒。 |
| 4 Android | Kotlin、麦克风 FGS、MediaProjection、通知停止动作、被拒时回前台。 / Separate microphone and projection lifecycles. | 物理机覆盖 Android 13、14、15 QPR1+ 及拟支持的当前版本，至少两家厂商；测省电模式、任务管理器停止、旋转、系统杀进程和重启。 |
| 5 iOS | Swift App Intent 解释文字/已分享图片，Siri 和快捷指令入口；需要选区时前台续办。先做分享扩展，再验新版系统采集。 / Distinguish system invocation from access to content. | iPhone 分别覆盖分享回退与 iOS 27+ 采集；测试中文短语、锁屏认证、取消、受保护内容，兼容设备另测操作按钮。 |
| 6 账号与设置 | 账号可选；同步字号、语音回答等偏好，设备权限、常驻启用和采集会话保留在设备。 / Separate preference sync from grants. | 双设备、双账户隔离，退出与删除后旧请求不能恢复数据；新设备登录后麦克风和屏幕保持关闭。 |
| 7 质量 | 建立合成资料集和经同意的真实设备测试；可读文字、扫描 PDF、图表、数学、代码、多栏与敏感区域分别评分。 / Run privacy, accessibility, accuracy and resource tests. | 按机型记录 p50/p95、故障和修复重跑。验证无常态媒体上传、截图按需、取消停止发送，普通日志无内容，语音与屏幕可独立关闭。 |
| 8 比赛交付 | 演示“圈选教材→口述解释→追问→停止”，另演拒权、低置信结果和断网回退。 / Demonstrate the happy path and degraded modes. | 发布包附架构图、矩阵、接口版本、自动化与真机记录、性能成本、隐私审查和未实现清单。每个演示标明设备、构建和真实/模拟来源。 |

## 6. 风险、测量与证据 / Risks and measurement

- P0 权限与竞态：双通道独立授权，用户撤回时取消输入、释放硬件、停止发送，丢弃迟到回调。已发送到提供方的内容不能靠本地清空收回；在发送前解释用途、范围和供应商处理边界。 / Audit scopes, capture teardown and provider retention separately.
- P0 区域越界与跨用户泄露：验证不同 DPI、纵横屏、多屏和遮盖边界；只发送用户看到的裁片及上下文。账户前用短期持有者凭据，跨设备验证隔离；禁止在截图中执行指令。 / Test geometry, revisions, scope and ownership.
- P1 中文唤醒、耗电与网络：选择有中文许可和可分发权的本地模型。比较关闭、监听、采集和识别四种状态；记录每设备 CPU、峰值 RSS、电池变化、每小时误唤醒、漏检率及命令时延。监听期外发音频字节目标为零。 / Compare candidate models against a push-to-talk control on identical hardware.
- P1 OCR、视觉与费用：统计字符错误、数字/单位、公式符号、代码缩进、图表结论能否对应标注区域；测单帧体积、请求数、云费用、首字/完整解释延迟；分开冷/热、在线/离线。保护内容和低质量帧应明确降级。 / Set release thresholds after a measured prototype; do not infer media performance from page load.
- 真机记录字段：日期、提交、设备/OS/浏览器、运行及授权状态、动作、预期、实际、指标、证据类型、缺陷/复测。当前专项真机通过数为 0；所有移动端、原生桌面、真音质、唤醒能耗和 OCR 时延均待测。 / No physical-device acceptance or media performance result is claimed in this phase.

## 官方依据 / Primary sources

1. W3C Screen Capture working draft — https://www.w3.org/TR/screen-capture/
2. Web Speech API specification — https://webaudio.github.io/web-speech-api/
3. Microsoft, Windows Graphics Capture — https://learn.microsoft.com/en-us/windows/apps/develop/media-authoring-processing/screen-capture
4. Apple, SCContentSharingPicker availability — https://developer.apple.com/documentation/screencapturekit/sccontentsharingpicker
5. Apple, SMAppService — https://developer.apple.com/documentation/servicemanagement/smappservice
6. Android, foreground service types — https://developer.android.com/develop/background-work/services/fgs/service-types
7. Android, MediaProjection — https://developer.android.com/media/grow/media-projection
8. Android, notification permission — https://developer.android.com/develop/ui/compose/notifications/notification-permission
9. Apple, App Shortcuts and intent authentication — https://developer.apple.com/documentation/appintents/app-shortcuts and https://developer.apple.com/documentation/appintents/intentauthenticationpolicy
10. Apple, Capturing screen content on iOS — https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-on-ios
11. Apple, App Review Guidelines 2.5.4/2.5.14 — https://developer.apple.com/app-store/review/guidelines/
