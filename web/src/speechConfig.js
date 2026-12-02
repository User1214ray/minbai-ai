/**
 * 方言与语音能力的唯一前端来源：服务端 /api/v1/capabilities → speech。
 * 这里只做派生，不保存第二份方言名单。
 */
export const UNKNOWN = 'unknown';

export function dialectById(speech, id) {
  return speech?.dialects?.find(dialect => dialect.id === id) || null;
}

export function dialectName(speech, id) {
  return dialectById(speech, id)?.name || '普通话';
}

const speakable = new Set(['verified', 'prototype', 'pending']);

/** 回复语音下拉：可合成的方言，待验证的带标注。 */
export function replyVoiceOptions(speech) {
  const options = [{value:UNKNOWN, label:'未能确定，请选择（按普通话回答）'}];
  for (const dialect of speech?.dialects || []) {
    const status = dialect.capabilities?.tts?.status;
    if (!speakable.has(status) || !dialect.voice) continue;
    options.push({value:dialect.id, label:status === 'pending' ? `${dialect.name}（待验证）` : dialect.name});
  }
  return options;
}

/** 录音语种下拉：能走转写的方言。 */
export function recordingOptions(speech) {
  const options = [{value:'auto', label:'自动识别'}];
  for (const id of speech?.selectable || []) {
    if (id === 'mandarin') continue;
    const status = dialectById(speech, id)?.capabilities?.asr?.status;
    options.push({value:id, label:status === 'pending' ? `${dialectName(speech, id)}（待验证）` : dialectName(speech, id)});
  }
  if (speech?.directQuestion && speech.selectable?.includes('mandarin')) {
    options.push({value:'mandarin', label:dialectName(speech,'mandarin')});
  }
  return options;
}

export function providerLabel(provider) {
  return provider ? `${provider.vendor.split(' / ')[0]} · ${provider.model}` : '';
}

export function providerSource(speech, stage) {
  const provider = speech?.providers?.[stage];
  return provider ? {publisher:providerLabel(provider), url:provider.url, model:provider.model} : null;
}

export function methodNote(method) {
  return {
    selected:'按你选择的方言转写。',
    asr:'转写服务标记为粤语。',
    audio:'根据录音判断，可手动纠正。',
    lexicon:'根据用词推测，可手动纠正。',
    mixed:'录音里像是不止一种话，请选择一种。',
    unknown:'没能确定是哪种话，可以手动选择。',
  }[method] || '';
}
