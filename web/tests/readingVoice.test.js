import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readingVoiceContext,recentVoiceHistory,wakeQuestion} from '../src/readingVoice.js';
import {encodeWav} from '../src/recordWav.js';

test('wake word accepts spoken AI and ignores unrelated speech',()=>{
  assert.equal(wakeQuestion('请解释缓存'),null);
  assert.equal(wakeQuestion('明白 AI。'),'');
  assert.equal(wakeQuestion('明白 A.I.，给我解释一下缓存是什么意思'),'给我解释一下缓存是什么意思');
});

test('follow-ups keep the prior topic, while a named dialect question can change it',()=>{
  const text = '本金是原有资金。\n利息是资金成本。';
  const previous = readingVoiceContext('利息是什么意思',{text,paragraph:1});
  assert.equal(readingVoiceContext('它和本金有什么关系',{text,paragraph:1,previous}).focus,'利息');
  assert.equal(readingVoiceContext('本金係乜嘢',{text,paragraph:2,previous}).focus,'本金');
  assert.equal(readingVoiceContext('解释这段话',{text,paragraph:1,previous}).context,'本金是原有资金。');
  const turns = Array.from({length:6},(_,i)=>({question:String(i),answer:'答'.repeat(600)}));
  assert.deepEqual(recentVoiceHistory(turns).map(turn=>turn.question),['2','3','4','5']);
  assert.equal(recentVoiceHistory(turns)[0].answer.length,550);
});

test('recording is encoded as bounded mono PCM WAV at 16 kHz',()=>{
  const bytes = encodeWav(new Float32Array(48_000*13).fill(.5),48_000);
  const view = new DataView(bytes.buffer);
  assert.equal(new TextDecoder().decode(bytes.subarray(0,4)),'RIFF');
  assert.equal(view.getUint16(22,true),1);
  assert.equal(view.getUint32(24,true),16000);
  assert.equal(view.getUint32(40,true),12*16000*2);
  assert.equal(view.getInt16(44,true),16383);
});

test('voice request uses a real excerpt around the nearest matching term',()=>{
  const text = '普通段落\n' + '文'.repeat(1700) + '缓存能减少重复读取。';
  const result = readingVoiceContext('给我解释一下缓存是什么意思',{text,paragraph:1});
  assert.equal(result.focus,'缓存');
  assert.ok(result.context.includes('缓存能减少重复读取'));
  assert.ok(result.context.length<=1600);
  assert.equal(result.question,'给我解释一下缓存是什么意思');
  assert.equal(readingVoiceContext('解释一下这是什么意思',{text,paragraph:2}),null);
  const selected = readingVoiceContext('解释这句话',{
    text,paragraph:2,selection:{focus:'普通段落',context:'这里是普通段落'}
  });
  assert.equal(selected.focus,'普通段落');
  assert.equal(selected.context,'这里是普通段落');
});
