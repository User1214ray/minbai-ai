# 刘看山 · 互动模型 / Liukanshan Interactive Model

从明白 AI 阅读工作台的 `f7f1ce5` 拆出。移动指针，刘看山会看向你；点击或轻触模型，它会跳一下。按住约 0.3 秒后左右拖动可转身，松手后保持朝向。启用系统减少动态效果时显示静止姿态。模型加载失败时显示海报。

Extracted from Reader Studio at `f7f1ce5`. Move the pointer to guide the mascot's gaze. Click or tap it to hop. Hold for 0.3 seconds and drag horizontally to turn it. Release to keep the chosen direction. Reduced motion shows a still pose. A poster is available if 3D loading fails.

## 本地运行 / Run locally

```sh
cd web
npm ci
npm run dev
```

打开终端显示的网址。整个应用为静态前端，无需配置后端或密钥。
Open the URL printed by Vite. The app runs entirely in the browser.

## 开发 / Development

在动作预览中输入“我没看懂”“我有点难过”或“我看懂了”，分别查看解释、安抚和庆祝。空闲时保持轻微待机动作。语境演示使用本地规则。
Enter a Chinese cue for clarification, distress or success to preview the corresponding performance. The character idles quietly between interactions. The demo classifies cues locally.

可编辑角色为 `web/public/models/liukanshan-rigged.glb`，含 9 个蒙皮网格、20 个关节与 5 段动画。每次打开或刷新首页时，刘看山面向用户歪头挥手，掌心朝前并显示问候气泡。减少动效模式显示静态招手姿势。安装 NumPy 和 Pillow 后运行 `python docs/reference/mascot/build_character.py` 可重新生成模型。
The rigged GLB contains nine skinned meshes, twenty joints and five animation clips. Each time the home page opens or reloads, the mascot faces the viewer, tilts its head and waves palm forward beside a greeting bubble. Reduced motion shows a still greeting pose. Regenerate the model with the script above using Python, NumPy and Pillow.

- `web/src/mascot3d.js` — 场景、光照、动作 / scene, lighting and motion.
- `web/public/models/liukanshan.glb` — 网页模型 / web model.
- `docs/reference/mascot/` — 原始模型与压缩脚本 / source model and optimization script.

在 `web` 下执行 `npm run build`，静态站点输出到 `dist`。运行 `npm run preview` 后，在另一个终端执行 `npm test`。首次运行浏览器测试前执行 `npx playwright install chromium`，或通过 `CHROMIUM_EXECUTABLE` 指定已安装的 Chromium。

From `web`, run `npm run build` to generate the static site in `dist`. Start `npm run preview`, then run `npm test` in a second terminal. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_EXECUTABLE` to an existing executable.
