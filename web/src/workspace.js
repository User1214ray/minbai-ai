export function parseText(text) {
  if (typeof text !== 'string' || !text.trim()) return {status:'error', message:'请先放入一段原文。'};
  if (Array.from(text).length > 20000) return {status:'error', message:'原文最多 20,000 字，请分篇阅读。'};
  if (text.includes('\0')) return {status:'error', message:'这个文件含有二进制内容，请选择纯文本。'};
  return {status:'ok', text};
}

export async function readLocalFile(file) {
  if (!file || !/\.txt$/i.test(file.name) || (file.type && file.type !== 'text/plain')) {
    return {status:'error', message:'请选择 UTF-8 编码的 .txt 纯文本文件。'};
  }
  if (file.size > 256 * 1024) return {status:'error', message:'文件超过 256 KB，请分篇导入。'};
  try {
    return parseText(new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()));
  } catch {
    return {status:'error', message:'无法读取为 UTF-8 文本，可以直接粘贴原文。'};
  }
}

export function sourceParagraphs(text) {
  return text.split(/\r\n|[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u).map(line=>line.trim()).filter(Boolean);
}

export function makeOutline(text) {
  return sourceParagraphs(text).map(line => {
    const sentence = line.match(/^[^。！？!?]+[。！？!?]?/u)?.[0] || line;
    const chars = Array.from(sentence);
    return chars.length > 22 ? chars.slice(0, 22).join('') + '…' : sentence;
  });
}

export function readAloud(text, {synth = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance, lang = 'zh-CN', rate = 1, onEnd = () => {}} = {}) {
  const localVoices = synth?.getVoices().filter(voice => voice.localService) || [];
  const voice = localVoices.find(item => item.lang.toLowerCase() === lang.toLowerCase())
    || localVoices.find(item => item.lang.split(/[-_]/)[0] === lang.split('-')[0]);
  if (!voice || !Utterance) return {status:'error', message:'设备尚无可用的本地中文语音。可在系统语音设置中添加。'};
  try {
    const parts = text.match(/[\s\S]{1,180}(?:[。！？\n]|$)|[\s\S]{1,180}/gu) || [];
    synth.cancel();
    let stopped = false;
    let index = 0;
    function next() {
      if (stopped) return;
      if (index >= parts.length) { onEnd(); return; }
      const utterance = new Utterance(parts[index++]);
      utterance.lang = voice.lang;
      utterance.voice = voice;
      utterance.rate = rate;
      utterance.onend = next;
      utterance.onerror = () => { if (!stopped) onEnd('朗读已中断。'); };
      synth.speak(utterance);
    }
    next();
    return {status:'ok', stop() { stopped = true; synth.cancel(); }};
  } catch {
    return {status:'error', message:'设备暂时无法朗读。'};
  }
}
