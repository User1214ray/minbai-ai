import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readingVoiceContext,wakeQuestion} from '../src/readingVoice.js';

test('wake word accepts spoken AI and ignores unrelated speech',()=>{
  assert.equal(wakeQuestion('请解释缓存'),null);
  assert.equal(wakeQuestion('明白 AI。'),'');
  assert.equal(wakeQuestion('明白 A.I.，给我解释一下缓存是什么意思'),'给我解释一下缓存是什么意思');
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
