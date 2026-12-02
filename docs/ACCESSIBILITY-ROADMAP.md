# 明白 AI 可访问性审查与开发路线 / Accessibility audit and development roadmap

审查基线为 GitHub `main` 的 `511910b`。检查了阅读、简明版、词语卡、侧边助手、朗读和屏幕圈画。证据来自源码、桌面 Chromium、320 CSS 像素宽的触屏模拟、测试夹具及一处真实解释请求。此报告没有改动产品代码。真机读屏、方言识别准确率和目标用户理解效果仍需验证。

Baseline: GitHub `main` at `511910b`. The review covered reading, simplification, term cards, the side assistant, narration and annotation. Evidence comes from source review, desktop Chromium, a 320 CSS-pixel touch viewport, test fixtures and one live explanation request. No application code was changed. Real assistive-technology use, dialect accuracy and comprehension outcomes still require testing.

## 一、谁会在哪一步遇到困难 / Who may encounter barriers

| 使用需求 / Need | 目前的障碍 / Current barrier |
| --- | --- |
| 老年读者或数字操作经验较少的读者 / Older readers or people less familiar with digital tools | 同一任务可能出现在顶部设置、底部工具和浮动助手里。全文朗读的按钮在桌面隐藏；首次使用语音还需理解授权、唤醒和等待状态。字体设置已经有 16–32px、行距和背景选项，但读者需要先找到设置。 / Full-article narration is hidden on desktop. Tools are spread across several surfaces. Useful type, spacing and background controls must be discovered first. |
| 小朋友或低识字率读者 / Children or readers with limited literacy | 现在的解释有白话、语境和例子，但没有统一的「先一句话，再按需看例子」顺序，也没有验证生成内容是否使用常用词或保留原文限制。 / Plain explanations and examples exist, but the reading sequence and fidelity are unverified. |
| 阅读理解障碍、注意力或工作记忆易疲劳的人 / Readers with comprehension, attention or working-memory needs | 等待简明版时正文消失，长文可能只能手工拆篇。刷新会回首页。公网侧边助手只留一条回答，追问时旧回复无法回看。 / The source disappears while simplification runs, long articles can fail, reload drops the reading session, and the public assistant replaces its previous reply. |
| 低视力、盲人或只用键盘的读者 / Low-vision, blind or keyboard-only readers | 首页跳读链接缺少目标，原文／简明版的 tab 没有方向键行为，手机词语卡也会让焦点离开。圈画虽有具名工具，但纯键盘无法指定目标。 / The home-page skip link has no target, tabs lack arrow-key behavior, focus can leave the mobile term sheet, and the drawing target is pointer-only. |
| 聋人、听障或不方便说话的读者 / Deaf, hard-of-hearing or non-speaking readers | 已有文字输入和答复。需要让文字成为同等入口，并把「正在听」「再按一次可停止」「已识别」等状态可视化。当前唤醒流程没有可编辑的转写确认。 / Text input and answers already exist. Written entry and clear visible microphone states should be equivalent; wake-up currently submits without an editable draft. |
| 手抖、精细动作受限或屏幕很小的读者 / Readers with fine-motor limitations or very small screens | 画笔需要画准。只改颜色或粗细仍不能替代手势；固定工具条也可能挤占正文。 / A brush still requires a precise gesture, and fixed controls can reduce reading space. |

这些是按任务和能力归纳的设计需求。老年、小朋友、读写困难、视障与听障读者的使用方式存在重叠，也各有差异。应让读者自己选字号、声音、阅读节奏和输入方式。 / These are task-based needs. Offer reader-controlled settings without assigning people to an age or disability profile.

## 二、复现结果与可行性 / Findings and feasibility

| 优先级 / Priority | 已观察的不足 / Evidence | 可行性结论 / Feasibility |
| --- | --- | --- |
| **P0** | 首页按 Tab 聚焦「跳到正文」时，`#main` 不存在；阅读页有目标。原文 tab 聚焦后按右方向键，焦点没有移动，tab 也没有 `aria-controls`。 / Missing home skip target and incomplete tab interaction. | 直接修复。两种工作区可共用主内容锚点；原文／简明版有稳定的内容区域，可按原生按钮或完整 tabs 模式实现。 / Straightforward with existing landmarks and view state. |
| **P0** | 在 320px 触屏模拟中，词语解释底部面板打开后按 Tab，10 次检查中有 4 次焦点落在面板外。 / Focus left the mobile term sheet in four of ten successive Tab checks. | 已做临时原型。浏览器原生 `dialog.showModal()` 能打开并把初始焦点放在段落选择框，键盘可确认关闭。改造时还需验证关闭后回到原词。 / Native dialog keyboard flow worked in a disposable prototype. |
| **P0** | 画笔有颜色、粗细和取消按钮，但画布不可用键盘操作；单用键盘无法标注，确认按钮始终禁用。 / The brush controls are named, but keyboard-only use cannot choose an area or enable confirmation. | 已做临时原型。键盘选第 2 段，取到 71 字原文，复用现有 `/api/explain` 返回 HTTP 200 和答案。文章内用段落选择；非文字截图另做可用方向键调整大小及位置的矩形选区。 / A keyboard paragraph selector reached the live explanation API. A separate keyboard-adjustable rectangle for image-only targets still needs a prototype. |
| **P0** | 导入 8,001 字成功，切换简明版收到 HTTP 400，上限 8,000 字。4 段样文在等待生成时，正文段落数从 4 变成 0。 / At 8,001 characters, import succeeded and simplification failed. A four-paragraph article went blank during generation. | 已做分批原型。9,483 字、12 段的测试文章分成两批，使用已有解析器保留全部段落编号。原型使用模拟模型，真实长文延迟、质量和成本仍需测。 / The batching proof preserved all 12 IDs across two batches; model latency, fidelity and cost are unverified. |
| **P0** | 现有简明版校验接受了把「20 元且仅会员适用」改成「99 元且人人适用」的故障注入结果。 / The existing output validator accepted a deliberately corrupted amount and eligibility condition. | 数字、单位及空段落可以加保守检查和原文回退。条件和否定可能被改写表达，需要人工标注样本验收。 / Detect obvious changes and fall back to the source; validate paraphrased constraints with human-reviewed examples. |
| **P1** | 1280px 桌面阅读页没有可见「朗读全文」；移动端「暂停朗读」实际上取消合成，再点从开头重来。源码只接受本地中文音色。 / Narrate-all is desktop-hidden, “pause” cancels, and synthesis requires a local Chinese voice. | 可以先做全端「朗读本段」「停止」和段落级续读，避免依赖跨浏览器暂停。云端朗读代码已有独立分支，合并前确认设备降级和发送范围。 / Paragraph-level playback uses existing IDs; opt-in cloud narration exists on a branch and needs integration testing. |
| **P1** | 公网基线的问答状态只保留最新回答；刷新文章回到首页。禁用浏览器语音识别后，320px 仍有文字入口，画笔工具未造成横向溢出。 / Only one reply is kept, and reload returns to the home page. The typed path and narrow layout worked with recognition disabled. | 问答历史可从方言语音分支拆出。正文继续阅读可先做会话级书签；若要跨浏览器会话保存原文或问答，采用用户主动开启和清空。 / Reuse the branch’s thread history. Start with session-level position recovery; make longer retention opt-in and clearable. |
| **P1** | 默认白字配主按钮 `#1772F6` 测得 **4.40:1**，低于普通字号文字的 4.5:1。样文首个内联术语约 36×32px，不能凭这一例判定整站触控达标。 / The default primary button measured 4.40:1; one inline term measured 36×32px. | 可用主题变量修正按钮、边线和焦点环，并在所有主题复测。独立核心操作按至少 44×44 CSS px 的产品目标设计；内联词语另提供可键盘到达的「解释本段」。 / Token changes are straightforward. Use a 44×44 product target for primary standalone actions and keep a paragraph-level alternative. |
| **P2** | 文本是否真的更好懂、语音能否在真实环境识别老年人或儿童的声音、方言用词是否自然、分享截图是否让人明白发送范围，当前没有目标用户证据。 / Target-user comprehension, voice recognition and export understanding are unverified. | 有条件可行。先验证按钮、文字和本段朗读，再补真机录音样本与分人群访谈。方言语音独立优化，保留普通话文字和人工更正。 / Proceed with device and user trials. Keep dialect work separate and retain Mandarin text and correction. |

现有能力可复用：全站尊重系统减少动效，已经有字号、行距、底色、原文和简明版切换，圈画要确认才发送，现有示例文章可作为带答案的验收素材。 / Build on reduced-motion support, reading preferences, original and plain modes, confirmation before capture, and the supplied example articles.

## 三、开发顺序与验收 / Delivery order and acceptance

### 1. P0 — 任何输入方式都能继续阅读 / Unblock the core reading journey

- 修首页与阅读页跳读锚点。补齐原文／简明版切换的键盘语义和选中态。词语解释底部面板改为原生模态，设初始焦点、Escape 和关闭后的焦点回归。主要按钮加可见焦点、检查固定条是否遮盖焦点。 / Fix landmarks, tab semantics, native modality, focus return and fixed-control overlap.
- 每段提供「解释本段」的等价入口。进入时宣布“第几段”和短摘录，让键盘、读屏和触摸都能选中。需要看图时再做矩形选区和上传预览。 / Add a named paragraph action with a short excerpt and an input-neutral picker. Prototype accessible image selection separately.
- 验收用例：键盘从首页打开示例、定位段落、查看解释、关闭后回到原词。手机模拟上无需圈画完成同样任务。320 CSS px、200% 浏览器缩放、减少动效和三种主题均检查一次。真机再测 NVDA/Edge、VoiceOver/Safari 和 TalkBack/Chrome。 / Verify end-to-end keyboard and narrow-screen flows. Check zoom, reduced motion, themes and real screen readers.

### 2. P0 — 简明版始终保留能读的原文 / Keep a readable source during simplification

- 先改前端状态：对话与简化请求等待、失败或取消时，原文始终可读，段落定位保持，状态通过文字和读屏状态消息反馈。 / Preserve the original and reading position through waiting, failure and cancellation.
- 再做按段生成，优先处理当前段及相邻段。内部请求控制在现有长度上限内，以原段 ID 对齐；同一篇的晚到响应不得覆盖换文后的状态。对潜在数字、单位或关键限定变化显示原文回退，不把它标成 AI 改写。 / Generate in bounded batches around the current passage. Preserve stable IDs, reject stale responses and label source fallbacks honestly.
- 验收 8,001 字和接近 20,000 字的文章。加入人工核对的金额、比例、期限、否定和资格条件用例。验收样本中不得把关键事实改错；保留原文对照和重试入口。 / Test throughout the accepted length range. Use reviewed facts and exceptions as a release gate.

### 3. P1 — 组织文字、声音和追问 / Improve comprehension through text, audio and follow-ups

- 入口先收敛到「读本段」「解释本段」「用简单的话说」。回答首层只呈现一两句白话，按需展开例子和原文。用「一句话」「举例」「看原文」等动作标签，避免让年龄或障碍标签决定能力。 / Lead with actionable, plain-language choices and reveal detail on demand.
- 全端提供本段朗读、停与从当前段再听，补足可见的进度、转写确认和麦克风状态。文字和语音使用同一份答案。能没有声完成全流程，也能不用鼠标完成正文选择。 / Add paragraph audio and visible controls on every viewport. Provide an editable voice draft and equivalent typed output.
- 从 `codex/voice-framework-dialect-replies` 单独取问答历史和清除逻辑后验收。语音或截图失败应保留已有答案与问题。云端朗读和录音走已有独立分支，分别验收授权说明和真机体验。 / Reuse conversation history without bundling experimental speech. Preserve prior replies on failure and validate opt-in cloud features independently.

### 4. P2 — 核对目标读者能否独立完成 / Validate with target readers

- 使用三项共同任务：看懂一段说明、弄清一个词、接着问一句。另设任务验证关闭麦克风、返回阅读位置以及解释失败后从原文继续。记录独立完成率、首次成功耗时、误操作、请求帮助次数，以及能否用自己的话复述原意。 / Measure independent completion, time, errors, help requests and accurate restatement.
- 首轮先覆盖老年或低数字熟练度、阅读理解困难、低视力或读屏使用者、听障或不能使用音频的人群；如招募儿童，安排监护人知情并使用示例材料。每组先做少量形成性测试，按障碍严重度修复，再复测。浏览器模拟和自动检查作为回归依据。 / Conduct formative testing across priority needs, with guardian involvement for children, then fix blockers and repeat.
- GitHub 按工作包分开提交。完成第 1、2 步的阻断项后再更新公网基础版；方言和更广的截图交互各自验收。 / Ship discrete changes. Release the core fixes together after acceptance; validate dialect and extended image input separately.

## 参考 / References

- 无障碍验收基准 / Accessibility criteria · [WCAG 2.2](https://www.w3.org/TR/WCAG22/)（1.4.3 对比度、1.4.10 重排、2.1.1 键盘、2.4.3 焦点顺序、2.4.11 焦点不被遮挡、2.5.7 拖动替代、2.5.8 目标尺寸）
- 认知可访问性设计 / Cognitive accessibility · [W3C Making Content Usable](https://www.w3.org/TR/coga-usable/)
- 网页语音支持范围 / Browser speech support · [MDN SpeechRecognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)
- 项目模块、接口与测试 / Project modules, APIs and tests · [功能索引 / Feature map](FEATURE-MAP.md)
