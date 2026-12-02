import {sourceParagraphs} from './workspace.js';

const BATCH_CHARS = 6000;
const BATCH_PARAGRAPHS = 48;
const SEGMENT_CHARS = 4800;

function segmentsOf(text) {
  if (Array.from(text).length <= BATCH_CHARS) return [text];
  const sentences = text.match(/[^。！？；]+[。！？；]*|[。！？；]+/gu) || [text];
  const lines = [];
  let line = '';
  let size = 0;
  for (const sentence of sentences) {
    const length = Array.from(sentence).length;
    if (line && size+length>SEGMENT_CHARS) {lines.push(line);line='';size=0;}
    line += sentence;
    size += length;
  }
  if (line) lines.push(line);
  return lines;
}

export function planPlainReading(text) {
  const pieces = sourceParagraphs(text).flatMap((line,index)=>segmentsOf(line).map(value=>({paragraph:index+1,text:value})));
  const batches = [];
  let size = 0;
  for (const [id,piece] of pieces.entries()) {
    const length = Array.from(piece.text).length;
    if (length > BATCH_CHARS) continue;
    let batch = batches.at(-1);
    if (!batch || size+length+1>BATCH_CHARS || batch.length>=BATCH_PARAGRAPHS) {
      batch = [];
      batches.push(batch);
      size = 0;
    }
    batch.push({...piece,id});
    size += length+1;
  }
  return {batches,pieces};
}

export function nearestPlainBatch(batches,done,paragraph) {
  let best = -1, distance = Infinity;
  for (const [i,batch] of batches.entries()) {
    if (done.has(i)) continue;
    const next = Math.max(batch[0].paragraph-paragraph,paragraph-batch.at(-1).paragraph,0);
    if (next<distance) {best=i;distance=next;}
  }
  return best;
}

export function applyPlainBatch(values,batch,result) {
  const next = new Map(values);
  const items = new Map(result.paragraphs.map(item=>[item.index,item]));
  for (const [i,piece] of batch.entries()) {
    const item = items.get(i+1);
    if (item && !item.fallback && typeof item.text === 'string' && item.text.trim() && item.text !== piece.text) {
      next.set(piece.id,item.text);
    }
  }
  return next;
}

export function plainParagraphs({pieces},values) {
  const result = new Map();
  for (const [i,piece] of pieces.entries()) {
    const entry = result.get(piece.paragraph) || {text:'',changed:false};
    entry.text += values.get(i) ?? piece.text;
    entry.changed ||= values.has(i);
    result.set(piece.paragraph,entry);
  }
  return result;
}
