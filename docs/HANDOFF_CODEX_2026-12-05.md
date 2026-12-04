# Codex 交接：明白 AI 阅读工作台方言语音改造（2026-12-05）

## 一句话状态

`reader-studio` 已把 9 种方言全部导入数据层、原音频直接理解、统一 `natural-warm` 口语稿；后端 82 项、前端 30 项测试通过；已上线并验证可访问。7 种 `pending` 方言仍缺母语者听审，不能宣称生产级准确率。

## 仓库与分支

- 仓库：`https://github.com/User1214ray/minbai-ai.git`
- 子目录即独立仓库：`C:/mingbai-ai/reader-studio`
- 工作分支：`integrate/dialect-voice-framework`
- 上一次已推送提交：`4182288 feat(dialect): import nine varieties and warm spoken replies`
- 本次待提交内容：`web/vite.config.js`、`test-artifacts/*.json`、`docs/HANDOFF_CODEX_2026-12-05.md`

> 注意：`C:/mingbai-ai` 根目录是另一个仓库，里面有大量与本次无关的改动/删除，不要在这里提交。

## 已完成的改动

| 文件 | 改动 |
|---|---|
| `server/data/dialect_registry.json` | v1.1.0 → v1.2.0；北京/陕西/南京/天津从 `not-available` 升为 `pending`，接入 Dylan/Marcus/Li/Peter；新增 `spokenStyle: natural-warm`；普通话口语稿从 `not-applicable` 升为 `pending` |
| `server/data/dialect_lexicon.json` | v1.0.0 → v1.1.0，新增甭/嘛/咥/嫽等 4 条词条；旧版备份 `dialect_lexicon.prev.json` |
| `server/data/speech_sources.json` | 更新 Omni/TTS 覆盖说明为 9 标签/9 音色 |
| `server/explanations.py` | 全部方言（含普通话）生成 warm 口语稿；`spoken_keeps_facts` 支持中文数字等价（三百 = 300） |
| `web/src/ReadingVoice.jsx` | 普通话口语稿也走云端朗读，不再只读文字 |
| `web/vite.config.js` | 增加 `allowedHosts: true`，修复预览代理域名被 Vite 拦成 403 的问题（本次新增） |
| `server/tests/test_speech.py` | 更新 9 方言断言，新增中文数字保真、普通话 warm 口语稿测试 |
| `web/tests/speechDialects.test.js`、`web/tests/reading-voice-browser.mjs` | 更新方言数量为 9、新音色断言 |
| `docs/DIALECT-COVERAGE-MATRIX.md` |  regenerated v1.2.0 矩阵与说明 |

## 关键设计决策

- 项目没有独立数据库；方言数据层就是 `server/data/dialect_registry.json` + `dialect_lexicon.json`（JSON，带校验、版本、原子发布、失败回退）。
- 原音频识别：`/api/v1/reading-speech/understand` 把用户原始 WAV 以 `input_audio` 直接交给 `qwen3-omni-flash`，不经 ASR 文字；单测断言不走 ASR。自动转写链路仍按 ASR 标记 → 音频模型 → 词条 → `unknown` 拒判取证。
- 语音回答：9 种方言共用 `natural-warm` 提示，先接住问题再用短句讲清楚，保留数字/单位/条件/否定/结论；数字或百分号丢失则丢弃口语稿，完整普通话文字始终保留。
- 不能承诺准确率：供应商不返回置信度，所有结果保留人工核对要求。

## 验证记录

- 后端：`pytest -q` → 82 passed
- 前端：`npm test` → 30 passed
- 构建：`npm run build:server` 通过
- 生产冒烟：`/api/health` ok、`/api/v1/capabilities` 显示 v1.2.0 / 9 可手选 / 9 可朗读 / 词库 1.1.0 8 条 / cloudSpeech=true、首页 HTTP 200
- 线上：`https://mingbai-reader.app.workbuddy.host/?sharecode=G645J5DXFH`（verified=true）
- 本地开发预览：`http://127.0.0.1:5188/`，后端 `8091`，`/api/health` 经代理 200；服务以 WorkBuddy 后台任务方式运行，重启会话后需重新启动

## 实测结论

| 项目 | 结果 |
|---|---|
| ASR 严格 CER | 0 / 0.1803 / 0.20 / 0.2083 / 0.75，平均 0.2677 |
| 完全匹配 | 1/5 |
| 方言判定 | 3/5 正确（普通话、粤语、上海话）；四川话/闽南语短样本按设计 `unknown` 拒判 |
| 口语稿与合成 | 9/9 方言生成 warm 口语稿且 TTS 成功 |
| 限制 | 普通话为 SAPI 合成音；粤语样本 17.85s/571KB 超过应用端 12s/410KB 校验；每种方言仅 1 条 smoke test |

证据文件（已随仓库提交）：`test-artifacts/dialect_recognition_accuracy_2026-12-04.json`、`test-artifacts/dialect_voice_warmth_2026-12-04.json`。

## 未完成 / 下一步

1. 7 种 `pending` 方言需母语者听审。听审包在仓库外：`C:/mingbai-ai/test-artifacts/dialect-review-2026-12-05.zip`，含 7 条音频、`听审说明.md`、`评分表.csv`、`招募渠道.md`。用户选择熟人转发，尚未回收评分。
2. 母语者听审通过后再把相应方言从 `pending` 升到 `verified`，并更新 `docs/DIALECT-COVERAGE-MATRIX.md` 的门槛表。
3. 仓库无 CI；每次发布需在托管平台手动触发部署。
4. 供应商音频留存条款、真机浏览器音色、AudioWorklet 真机路径仍未验证。

## 常用命令

```bash
cd reader-studio/server
.venv/Scripts/python -m pytest -q
.venv/Scripts/python tools/report.py

cd ../web
npm test
npm run build:server
npm run dev          # 端口 5188，代理 /api 到 8091

cd ../server
.venv/Scripts/python serve.py   # 端口 8091
```
