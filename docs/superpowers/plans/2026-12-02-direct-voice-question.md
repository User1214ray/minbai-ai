# 原声提问实现计划 / Direct voice question implementation plan

1. 给语音 API 增加独立的 `understand` 操作。沿用 WAV 校验，把每轮音频直接交给 Omni。测试原声上传、方言白名单、韶关提示、拒判和失败降级。 / Add an independent `understand` operation. Reuse WAV validation and give Omni the current audio. Assert original audio, allowed dialects, the Shaoguan hint, abstention and failures.
2. 加显式发送入口，保留原转写路径。仅对模型听清且判断与用户手选语种一致的录音直接提问。自动识别和韶关客家话均先确认理解文字，默认只显示文字，可主动选择语音。 / Add explicit submission, retaining transcription. Submit clear questions directly when audio classification agrees with the reader's explicit choice. Review automatic and Shaoguan Hakka questions before submitting and keep playback optional.
3. 复用文章选区与问答历史。加浏览器回归，检查两轮不同语种、发送前无请求、确认后保留上下文，以及未支持音色不误播。 / Reuse article selection and history. Assert two independent dialect turns, no traffic before consent, preserved context and no playback in the wrong voice.
4. 跑构建、前后端回归和公开录音小样本。韶关地区验收需要来源明确且带参考文本的当地测试录音。 / Run build, backend and browser tests, and a public audio smoke check. Regional validation needs sourced Shaoguan recordings with reference text.
