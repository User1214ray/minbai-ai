# 阅读助手语音框架 / Reader voice framework

此分支包含阅读对话、录音转写和按方言合成回复。文字气泡始终显示简体中文的普通话回答。确认后的语音方言只影响合成脚本和音色。

This branch contains the reader conversation, recorded transcription, and dialect-matched replies. Bubbles display standard written Mandarin in simplified Chinese. The confirmed reply dialect only affects the speech script and voice.

## 从录音到回答 / From recording to reply

1. 用户发送短录音后，Qwen3-ASR-Flash 返回转写。显式选择的方言优先。自动模式读取 ASR 的粤语标记，或让音频模型判断具体方言；无法确定时让用户检查下拉框，少量已核对词条可提供提示。
2. 用户确认转写和方言后提交。解释接口会传送相关原文和最近四轮问答，返回普通话文字及单独的方言口语稿。模型无法给出可靠的口语稿时仍显示文字。
3. 合成后尝试自动播放。系统拦截时，用户可以点播放。系统麦克风权限或网络失败时仍可文字提问。

1. After the user submits a short recording, Qwen3-ASR-Flash returns the transcript. An explicit choice takes priority. Auto mode uses the ASR Cantonese label or asks an audio model to identify the variety. A small verified glossary can suggest a choice; the user can correct it.
2. After confirmation, the explanation endpoint sends the article excerpt and up to four exchanges. It returns written Mandarin and a separate dialect speech script. If a reliable speech script is unavailable, the text is still shown.
3. Playback is attempted when audio is ready. The user can press play if the browser blocks autoplay. Typed questions remain available.

| 回复语音 / Reply language | 音色 / Voice |
| --- | --- |
| 普通话 / Mandarin | Cherry |
| 粤语 / Cantonese | Rocky |
| 四川话 / Sichuanese | Eric |
| 闽南语 / Minnan | Roy |
| 上海话 / Shanghainese | Jada |

网页唤醒词由浏览器识别，只能用它返回的文字推断方言。精确区分语音口音使用「方言录音」。浏览器权限、方言发音和方言识别率需用真实设备、母语者录音分别验证。

Browser wake-up exposes a transcript to the app. Use “方言录音” for audio-based accent detection. Validate permissions, pronunciation and accuracy on real devices with recordings from native speakers.

## 代码与资料 / Code and references

- 录音与回复交互 / Recording and replies · `web/src/CloudReadingSpeech.jsx`, `web/src/ReadingVoice.jsx`
- 转写、方言判断与音色映射 / ASR, dialect identification and voice mapping · `server/reading_audio.py`
- 方言释义与可追溯链接 / Dialect glosses and citations · `server/dialect_lexicon.py`
- 语音服务 / Speech services · [Qwen ASR](https://help.aliyun.com/zh/model-studio/qwen-asr-api-reference) · [Qwen Omni](https://help.aliyun.com/zh/model-studio/qwen-omni) · [Qwen3-TTS 音色 / Voices](https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list)
