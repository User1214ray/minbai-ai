import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annotateArticle} from '../src/concepts.js';
import {addDiscovered} from '../src/discovered.js';

const item = {term:'熵',plain:'描述系统可能状态分布的量。',contextual:'此处关注信息的不确定性。',example:'一枚公平硬币比固定朝上的硬币更难预测。'};
test('accepts a grounded model mark, rejects ungrounded, duplicate or incomplete cards',()=>{
  const original = '熵可以用来描述信息的不确定性。\r\n另一个段落。';
  const input = annotateArticle(original);
  const result = addDiscovered(input,[{...item,term:'不存在'},item,item,{term:'段落'}]);
  assert.equal(result.flatMap(p=>p.parts).filter(part=>part.concept).length,1);
  assert.equal(result.flatMap(p=>p.parts).map(part=>part.text).join(''),original);
  assert.equal(input.flatMap(p=>p.parts).some(part=>part.concept),false);
});
