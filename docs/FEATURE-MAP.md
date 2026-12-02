# 功能索引 / Feature map

公网使用 GitHub 的 `main`，由 Render 构建 Docker 镜像。方言语音和刘看山原型各有独立分支，便于单独验证与优化。 / Render builds the public app from `main`. Dialect speech and the standalone mascot each have a development branch.

| 模块 / Area | 前端入口 / Front end | 后端或素材 / Server or assets | 验证 / Verification |
| --- | --- | --- | --- |
| 阅读、导入、设置 / Reading, import and preferences | [StartPage](../web/src/StartPage.jsx), [ArticleReader](../web/src/ArticleReader.jsx), [workspace](../web/src/workspace.js), [preferences](../web/src/prefs.js) | [简明版 / Simplification](../server/simplification.py) | `npm run test:browser` |
| 词语提示和 AI 解释 / Concept hints and explanations | [concepts](../web/src/concepts.js), [PassageHelp](../web/src/PassageHelp.jsx), [reader API](../web/src/readerApi.js) | [explanations](../server/explanations.py), [discovery](../server/discovery.py) | `npm test`, `python -m pytest -q` |
| 知乎参考 / Zhihu references | [SourcePanel](../web/src/SourcePanel.jsx) | [sources](../server/sources.py), [接入说明 / Integration](ZHIHU.md) | `python -m pytest -q tests/test_zhihu.py` |
| 语音唤醒和朗读 / Voice wake-up and playback | [ReadingVoice](../web/src/ReadingVoice.jsx), [speech](../web/src/speech.js), [legacy assistant](../web/src/AssistPanel.jsx) | [commands](../server/commands.py), [explanations](../server/explanations.py) | `node tests/reading-voice-browser.mjs` |
| 屏幕画笔与视觉理解 / Screen annotation and vision | [ScreenAnnotation](../web/src/ScreenAnnotation.jsx), [capture and crop](../web/src/screenAnnotation.js), [styles](../web/src/screen-annotation.css) | [vision adapter](../server/media.py), [screen API](../server/main.py) | `node tests/screen-annotation-browser.mjs`, `node tests/assist-browser.mjs` |
| 刘看山与献花 / Mascot and flowers | [Mascot](../web/src/Mascot.jsx), [3D scene](../web/src/mascot3d.js), [performance](../web/src/performance.js), [flowers](../web/src/mascotFlower.js) | [骨骼模型生成 / Rig builder](reference/mascot/build_character.py) | `npm run test:3d`, `npm test` |

前端命令从 `web` 执行，后端命令从 `server` 执行。浏览器测试可用 `READER_TEST_URL` 指定本地或测试服务。 / Run front-end commands in `web` and back-end commands in `server`. Use `READER_TEST_URL` to target a running service.

无障碍主流程使用 `node tests/accessibility-browser.mjs` 验证。长文分批与继续阅读分别位于 [plainReading](../web/src/plainReading.js) 和 [readingSession](../web/src/readingSession.js)。 / Use the accessibility browser suite for the core journey. Batching and opt-in reading resume have dedicated modules.

## 分支与存档 / Branches and snapshots

- 当前屏幕圈画存档 / Screen annotation snapshot · `reader-studio-screen-annotation-v1`
- 方言语音 / Dialect speech · [独立分支说明 / Branch guide](https://github.com/User1214ray/minbai-ai/blob/codex/voice-framework-dialect-replies/docs/VOICE-FRAMEWORK.md)
- 刘看山原型 / Standalone mascot · [角色支线 / Mascot branch](https://github.com/User1214ray/minbai-ai/tree/codex/mascot-3d)
- 已有存档 / Earlier snapshots · `mascot-homepage-v1`, `reader-studio-2026-12-01`

## 屏幕圈画入口 / Screen annotation flow

「解释一下这个」打开阅读页画笔。虚线框显示会提交的画面范围。确认后，前端从当前文章渲染该区域并合成笔迹，调用 `POST /api/v1/screen/interpret`。截图导入和系统共享屏幕仍由语音与屏幕助手提供。 / A request such as “explain this” opens the brush over the visible article. After confirmation, the browser renders the area inside the dashed outline, adds the strokes and calls the screen interpretation endpoint. The existing assistant offers screenshot import and system screen sharing.
