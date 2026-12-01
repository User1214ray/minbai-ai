import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseText, readLocalFile, makeOutline, readAloud } from '../src/workspace.js';
import { explainPassage } from '../src/readerApi.js';

test('import preserves all characters and rejects blank or oversized input', () => {
  const text = ' 第一段。\r\n\r\n另一段😀。 ';
  assert.equal(parseText(text).text, text);
  assert.equal(parseText('   ').status, 'error');
  assert.equal(parseText('😀'.repeat(20000)).status, 'ok');
  assert.equal(parseText('字'.repeat(20001)).status, 'error');
});

test('file validation includes extension, size, content and UTF-8 decoding', async () => {
  const file = (parts, name, type='text/plain') => new File(parts, name, {type});
  assert.equal((await readLocalFile(file(['原文'], '笔记.txt'))).text, '原文');
  for (const invalid of [file(['a'], 'a.html'), file(['a'], 'x.txt', 'image/jpeg'),
    file([new Uint8Array(270000)], 'x.txt'), file(['a\0b'], 'x.txt'), file([new Uint8Array([255])], 'x.txt')]) {
    assert.equal((await readLocalFile(invalid)).status, 'error');
  }
});

test('outline follows original paragraph order and uses original text', () => {
  assert.deepEqual(makeOutline('第一段。很长。\r\n\n第二段。'), ['第一段。', '第二段。']);
});

test('speech uses an on-device voice and an explicit language', () => {
  const spoken = [];
  const voice = {lang:'zh-CN', localService:true};
  const synth = {getVoices:()=>[voice], cancel(){}, speak(item){spoken.push(item)}};
  class Utterance { constructor(text){ this.text = text; } }
  assert.equal(readAloud('示例', {synth, Utterance, lang:'zh-CN'}).status, 'ok');
  assert.equal(spoken[0].voice, voice);
  synth.getVoices = () => [{lang:'zh-CN',localService:false}];
  assert.equal(readAloud('私密', {synth, Utterance, lang:'zh-CN'}).status, 'error');
  assert.equal(spoken.length, 1);
});

test('explanation requests transmit bounded fields and return errors as values', async () => {
  const input = {focus:'缓存',context:'缓存减少重复访问。',mode:'plain',domain:'',title:'PRIVATE'};
  let body;
  const ok = {status:'ok',plain:'说明',contextual:'文中含义',example:'例子'};
  assert.deepEqual(await explainPassage(input,{fetcher:async (_url,init)=>{
    body = JSON.parse(init.body);
    return Response.json(ok);
  }}), ok);
  assert.equal('title' in body, false);
  assert.equal((await explainPassage(input,{fetcher:async()=>Response.json({}, {status:429})})).status,'error');
  assert.equal((await explainPassage(input,{fetcher:async()=>{throw new Error('SECRET')}})).message.includes('SECRET'),false);
});
