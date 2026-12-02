export function speechErrorMessage(code) {
  return {
    'not-allowed':'麦克风权限被拒绝，可在浏览器地址栏重新允许，或改用文字指令。',
    'service-not-allowed':'浏览器识别服务不可用，请改用文字指令。',
    'no-speech':'没有听到声音，请靠近麦克风再试。',
    'audio-capture':'没有找到可用的麦克风。',
    'network':'浏览器识别服务连接失败，可改用文字指令。',
  }[code] || '语音识别中断，请再试一次或改用文字指令。';
}

export function createRecognizer({onInterim = () => {}, onFinal = () => {}, onError = () => {},
  onEnd = () => {}, onStart = () => {}, continuous = false, Recognition} = {}) {
  const Ctor = Recognition === undefined
    ? (globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition) : Recognition;
  if (!Ctor) return null;
  let recognition;
  try { recognition = new Ctor(); } catch { return null; }
  recognition.lang = 'zh-CN';
  recognition.continuous = continuous;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onresult = event => {
    let interim = '', final = '';
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const item = event.results[index];
      if (item.isFinal) final += item[0].transcript;
      else interim += item[0].transcript;
    }
    if (interim) onInterim(interim);
    if (final.trim()) onFinal(final.trim());
  };
  recognition.onerror = event => {
    if (event.error !== 'aborted') onError(speechErrorMessage(event.error),event.error);
  };
  recognition.onend = () => onEnd();
  recognition.onstart = () => onStart();
  return {
    start() {
      try { recognition.start(); } catch { onError('语音识别暂时无法启动，请稍后再试。'); }
    },
    stop() { try { recognition.stop(); } catch { /* already stopped */ } },
    abort() { try { recognition.abort(); } catch { /* already stopped */ } },
  };
}
