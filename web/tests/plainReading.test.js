import assert from 'node:assert/strict';
import {test} from 'node:test';
import {applyPlainBatch,nearestPlainBatch,plainParagraphs,planPlainReading} from '../src/plainReading.js';
import {paragraphReadingContext,recentVoiceHistory} from '../src/readingVoice.js';
import {rectangleStroke} from '../src/screenAnnotation.js';

test('batches stay bounded and fall back without changing paragraph identities',()=>{
  const longSentence = '字'.repeat(8010);
  const longLine = '这是第一句话。'.repeat(1000);
  const original = '第一段。\n\n'+longSentence+'\n'+longLine+'\n\n最后一段。';
  const plan = planPlainReading(original);
  assert.ok(plan.batches.length >= 2);
  assert.ok(plan.batches.every(batch=>[...batch.map(piece=>piece.text).join('\n')].length<=6000));
  assert.equal(plan.batches.flat().some(piece=>piece.paragraph===2),false);
  const index = nearestPlainBatch(plan.batches,new Set(),4);
  assert.equal(plan.batches[index].at(-1).paragraph,4);
  const replies = {paragraphs:plan.batches[index].map((_piece,i)=>({index:i+1,text:'简写。',fallback:i===0}))};
  const draft = applyPlainBatch(new Map(),plan.batches[index],replies);
  const visible = plainParagraphs(plan,draft);
  assert.equal(visible.get(2).text,longSentence);
  assert.equal(visible.get(4).text,'简写。');
  assert.ok(visible.get(3).text.startsWith('这是第一句话。'));
});

test('a selected paragraph has a bounded excerpt and unrelated media does not enter text history',()=>{
  const context = paragraphReadingContext('起始\n'+'长'.repeat(2000),2);
  assert.equal(context.focus.length,400);
  assert.equal(context.context.length,1600);
  assert.ok(context.context.includes(context.focus));
  assert.equal(paragraphReadingContext('起始',2),null);
  const turns = Array.from({length:6},(_,i)=>({kind:i===5?'screen':'text',question:String(i),answer:'答'}));
  assert.deepEqual(recentVoiceHistory(turns).map(turn=>turn.question),['1','2','3','4']);
});

test('keyboard rectangle remains within the visible bounds',()=>{
  const bounds={left:20,right:340,top:100,bottom:420};
  const stroke=rectangleStroke(bounds,{x:95,y:85,w:30,h:45},'#1772f6',6);
  assert.deepEqual(stroke.points[2],{x:340,y:420});
  assert.deepEqual(stroke.points[0],stroke.points.at(-1));
});
