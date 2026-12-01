export function addDiscovered(paragraphs, items) {
  const seen = new Set(paragraphs.flatMap(p=>p.parts).filter(p=>p.concept).map(p=>p.text));
  return paragraphs.map(p=>{
    if (!p.number || seen.size>=12 || p.parts.some(part=>part.concept)) return p;
    const line = p.parts.map(part=>part.text).join('');
    const concept = items.find(item=>item && ['term','plain','contextual','example'].every(key=>
      typeof item[key]==='string' && item[key].trim()) && !seen.has(item.term) &&
      (!item.paragraph || item.paragraph===p.number) && line.includes(item.term));
    if (!concept) return p;
    const index = line.indexOf(concept.term);
    seen.add(concept.term);
    return {...p,parts:[{text:line.slice(0,index)}, {text:concept.term,
      concept:{...concept,query:concept.term,source:'AI 生成释义'}}, {text:line.slice(index+concept.term.length)}]};
  });
}
