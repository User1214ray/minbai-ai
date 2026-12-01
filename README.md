# 刘看山 · 互动模型 / Liukanshan Interactive Model

从明白 AI 阅读工作台的 `f7f1ce5` 拆出。移动指针，刘看山会看向你；点击或轻触模型，它会跳一下。启用系统减少动态效果时显示静止姿态。模型加载失败时显示海报。

Extracted from Reader Studio at `f7f1ce5`. Move the pointer to guide the mascot's gaze. Click or tap it to hop. Reduced motion shows a still pose. A poster is available if 3D loading fails.

## 本地运行 / Run locally

```sh
cd web
npm ci
npm run dev
```

打开终端显示的网址。整个应用为静态前端，无需配置后端或密钥。
Open the URL printed by Vite. The app runs entirely in the browser.

## 开发 / Development

- `web/src/mascot3d.js` — 场景、光照、动作 / scene, lighting and motion.
- `web/public/models/liukanshan.glb` — 网页模型 / web model.
- `docs/reference/mascot/` — 原始模型与压缩脚本 / source model and optimization script.

在 `web` 下执行 `npm run build`，静态站点输出到 `dist`。运行 `npm run preview` 后，在另一个终端执行 `npm test`。首次运行浏览器测试前执行 `npx playwright install chromium`，或通过 `CHROMIUM_EXECUTABLE` 指定已安装的 Chromium。

From `web`, run `npm run build` to generate the static site in `dist`. Start `npm run preview`, then run `npm test` in a second terminal. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_EXECUTABLE` to an existing executable.
