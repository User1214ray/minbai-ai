const wakeWord = /^明白\s*(?:a[\s.·-]*i(?![a-z])|诶\s*艾|爱)[\s.，。！？、,:：!?]*/iu;
const chars = value => Array.from(value);

export function wakeQuestion(text) {
  const clean = text.trim();
  const match = clean.match(wakeWord);
  return match ? clean.slice(match[0].length).trim() : null;
}

export function readingVoiceContext(question, {selection, text, paragraph}) {
  const clean = question.trim().replace(/[？?。！!]+$/u,'');
  const term = clean.replace(/^(?:请)?(?:给我|帮我)?(?:解释一下|解释|说说|讲讲)?\s*[:：]?\s*/u,'')
    .replace(/(?:是)?什么意思$|是什么$|怎么理解$/u,'').trim();
  const relative = !term || /^(?:这|那)(?:个|段|句|句话|段话|部分|里|一段|一句)?$/u.test(term);
  const lines = text.split(/\r\n|[\r\n]/u).map(line=>line.trim()).filter(Boolean);
  const current = lines[paragraph-1] || '';
  const matching = !relative && term.length > 1
    ? lines.map((line,index)=>({line,index})).filter(({line})=>line.includes(term))
      .sort((a,b)=>Math.abs(a.index-paragraph+1)-Math.abs(b.index-paragraph+1))[0]?.line
    : '';
  const selected = selection?.focus && selection?.context?.includes(selection.focus) ? selection : null;
  const line = selected?.context || matching || current;
  if (!line || (relative && !selected && chars(line).length > 400)) return null;
  const preferred = selected?.focus || (term && line.includes(term) ? term : '');
  const focus = chars(preferred || line).slice(0,400).join('');
  const offset = chars(line.slice(0,line.indexOf(focus))).length;
  const context = chars(line).slice(Math.max(0,offset-460),Math.max(0,offset-460)+1600).join('');
  return {focus,context,question:chars(clean).slice(0,300).join(''),mode:'brief'};
}
