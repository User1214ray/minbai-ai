# 刘看山的对话与待机表演 / Conversational and idle performance

策划草案，2026-12-01。目标体验是：我开始说话，它把注意力给我；我安静读书，它可以自己玩一会儿。  
Design draft, 2026-12-01. The character attends to the speaker and can quietly entertain itself while the reader is away.

## Muse 调研 / Research

Meta 的设计团队明确描述了三个体验：用户可以定制角色形象、名字和风格；角色下方显示当前工作摘要；点角色可打开活动与权限记录。用户还可以打断回复或连续发消息。公开首页引用了两个按状态命名的视频资源，文件名分别为 hatch_connecting.mp4 和 hatch_working.mp4。这些证据只覆盖公开页面和设计说明。登录后每句对话的动作选择、是否用分类模型、待机触发间隔及动画引擎仍待验证。  
Meta documents avatar customization, an activity summary below the avatar, a tappable activity history, and interruptible chat. The public landing page references separate connecting and working avatar videos. The production chat animation selector, idle cadence, renderer and model involvement remain unverified. [Design article](https://muse.ai/blog/how-we-designed-muse) · [Public experience](https://muse.ai/)

如能取得同一版本的交互页录屏，用相同停顿分别输入普通提问、求助、庆祝，再重复一遍。记录触发点、动作开始与结束、能否被打断。用“同一句话不同网络等待时间”和“同样等待时间不同话语”区分加载状态与内容反应。  
For a recorded reference session, repeat neutral questions, requests for help and celebrations at matched intervals. Vary response delay separately from wording. Record trigger, onset, end and interruption to distinguish service status from content-sensitive behavior.

## 表演脚本 / Performance beats

| 情境 / Cue | 动作与结束点 / Performance and exit |
|---|---|
| 开始输入 / Typing begins | 眼睛先回到输入区，头随后转正，手里的动作收住。保持倾听，连续按键不重复触发。 / Eyes shift first, then head and hands settle. Hold through the typing burst. |
| “我还是没懂” / Requests clarification | 轻侧头，手掌朝上，回复出现时指向具体解释。 / Tilt, open a palm, then gesture toward the explanation when available. |
| “我算出来了！” / Explicit success | 先抬眼，再蹲下跳一下，落地后尾巴慢半拍收住。每个成果只庆祝一次。 / Look up, crouch, hop, settle with a delayed tail follow-through. Celebrate once. |
| “我最近很难受” / Explicit distress | 放下双手，轻微前倾，维持安静注视。此轮禁用庆祝和嬉戏。 / Lower hands, lean slightly forward and hold quiet attention. Suppress play for this turn. |
| 正在查资料 / Lookup pending | 请求实际发出后才进入工作姿态。失败时收手看向提示，重试成功才点头。 / Start working on request dispatch. Acknowledge the actual outcome. |
| 空闲 / Idle | 尾巴扫过脚边，眼睛追过去，伸手够一下，收手回到原位。全过程无声。 / Follow the tail with the eyes, reach once, then settle silently. |

## 运行工作流 / Runtime workflow

1. **接收事件 / Receive events.** 输入开始、发送、首段回复、检索完成或失败、停止、切换对话等事件附带会话和轮次标识。 / Tag input, send, first reply, tool completion, failure, cancel and conversation switch with conversation and turn IDs.
2. **选择表演意图 / Select a cue.** 输入和请求事件由前端即时驱动。已有回复可附一个可选的白名单标签，如“解释”“澄清”“明确完成”“安抚”。首版也可由现有操作模式给出标签；标签缺失或含义不清就安静倾听。 / Local events drive immediate feedback. An existing response may carry one optional allowlisted cue. Existing UI modes can supply it in the first iteration. Default to attentive listening.
3. **调度 / Schedule.** 新输入、停止及切换会话可打断旧动作；待机优先级最低。同一轮只播放一次强调动作，迟到的旧回复不改变新一轮姿态。空中被打断时先收尾落地，眼神可立即回转。 / New interaction supersedes old turns. Deduplicate emphasis, ignore stale results and land safely when interrupted mid-jump.
4. **分层播放 / Animate.** 身体主轨负责站姿、跳跃和落地。头眼叠加视线，手臂做局部手势，尾巴做跟随。动作片段标记准备、强调和回位；每根骨骼同一时刻有明确控制者。 / Blend a body base with gaze, gesture and tail layers. Mark anticipation, accent and release. Assign one owner per joint at each moment.
5. **进入待机 / Enter idle.** 首轮试调：可见且空闲 8 秒只眨眼或换重心；25–45 秒后才可能演一次 2–4 秒的自娱动作。用洗牌队列避免连续重复。滚动阅读时只保留呼吸；标签页隐藏时暂停，回来不补播。 / Initial tuning only: quiet motion at 8 s, occasional 2–4 s play after 25–45 s. Shuffle variants, suppress elaborate play while scrolling, pause offscreen and discard missed events.

## 制作与验收 / Production and acceptance

| 阶段 / Stage | 交付与评审 / Deliverable and review |
|---|---|
| 1. 分镜 / Storyboards | 先画倾听、庆祝、玩尾巴各三个关键姿势。遮住文字也能分辨角色是在听人还是自娱。 / Draw three key poses per beat and review silhouettes without captions. |
| 2. 绑定 / Rig | 两条手臂、两条腿、头颈、双眼和两节尾骨可独立选中。眼部沿脸表面运动，关节极限姿态检查裂缝、穿模、脚底滑动。 / Produce independent controls and check facial attachment, seams, clipping and foot contact. |
| 3. 动作样片 / Motion prototype | 先做倾听、解释手势、庆祝跳、玩尾巴，支持逐段触发。调顺进出姿态后再接聊天。 / Review four individually triggerable clips and their transitions. |
| 4. 对话联动 / Conversation integration | 用固定事件回放测试澄清、成功、严肃语境、网络慢、失败、连续发两条消息。再在真实聊天验证。 / Replay scripted events before live conversation testing. |
| 5. 试用 / User testing | 比较角色是否贴合语境、是否打扰阅读。验证减少动态效果、关掉角色、手机尺寸、标签页暂停。 / Test contextual fit, distraction, reduced motion, hide control, mobile layout and background pause. |

首版验收场景：玩尾巴途中输入，立即把目光交给用户；连续请求只有最新一轮能驱动表演；“我终于看懂了”轻庆祝一次，“我没看懂”保持倾听；开启减少动态效果后用静态姿态表达相同状态。  
First milestone: interrupt tail play on typing, reject stale cues, distinguish explicit success from confusion, and communicate the same states with still poses under reduced motion.
