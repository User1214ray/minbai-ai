import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annotateArticle} from '../src/concepts.js';
import {samples} from '../src/samples.js';

const marks = article => article.flatMap(p => p.parts.filter(part => part.concept));

test('annotations preserve every source character including line endings and emoji', () => {
  const original = '\n\t 😀浏览器缓存。\r\n\r\n另一个段落。  ';
  const paragraphs = annotateArticle(original);
  assert.equal(paragraphs.flatMap(p => p.parts).map(part => part.text).join(''), original);
  assert.equal(paragraphs.filter(p => p.number).length, 2);
});

test('each example has contextual explanations, with one mark per short paragraph', () => {
  for (const sample of samples) {
    const paragraphs = annotateArticle(sample.text);
    const annotated = marks(paragraphs);
    assert.ok(annotated.length >= 2);
    assert.ok(annotated.every(p => p.concept.plain && p.concept.contextual && p.concept.example));
    assert.ok(paragraphs.every(p => p.parts.filter(part => part.concept).length <= 1));
  }
});

test('local sense selection distinguishes financial and mechanical leverage and abstains on ambiguity', () => {
  const finance = marks(annotateArticle('甲银行的杠杆放大了借款风险。'));
  const physics = marks(annotateArticle('支点两侧的力臂决定杠杆的作用。'));
  assert.match(finance[0].concept.plain, /借/);
  assert.match(physics[0].concept.plain, /支点/);
  assert.equal(marks(annotateArticle('他提到了杠杆。')).length, 0);
});

test('each card carries the original sentence around the marked occurrence', () => {
  const result = marks(annotateArticle('先打开网页。浏览器使用缓存来减少下载。关闭页面。'));
  assert.equal(result[0].concept.quote, '浏览器使用缓存来减少下载。');
});

test('prefers complete concepts and suppresses repeat marks for the same sense', () => {
  const result = marks(annotateArticle('浏览器的缓存命中能省去重复访问。\n缓存命中说明找到了可用副本。'));
  assert.deepEqual(result.map(p => p.text), ['缓存命中']);
});

test('detects explicitly defined terms outside the local vocabulary without inventing an example', () => {
  const result = marks(annotateArticle('蒸腾作用是指水分经植物叶片散发到空气中的过程。例如树叶会通过气孔散失水分。'));
  assert.equal(result[0].text, '蒸腾作用');
  assert.match(result[0].concept.plain, /水分/);
  assert.match(result[0].concept.example, /气孔/);
  assert.equal(marks(annotateArticle('今天我们去公园散步。')).length, 0);
});
