import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inkBounds,needsScreenTarget} from '../src/screenAnnotation.js';

test('only requests referring to an unspecified visual target open the brush',()=>{
  assert.equal(needsScreenTarget('给我解释一下这个是什么意思？'),true);
  assert.equal(needsScreenTarget('可以解释一下这里吗？'),true);
  assert.equal(needsScreenTarget('帮我看看这块怎么理解'),true);
  assert.equal(needsScreenTarget('给我解释一下缓存是什么意思'),false);
  assert.equal(needsScreenTarget('解释这段话'),false);
});

test('photo bounds include multiple strokes and stay inside the visible article',()=>{
  const visible = {left:30.3,top:90.2,right:330.6,bottom:640.5};
  assert.equal(inkBounds([],visible),null);
  assert.deepEqual(inkBounds([
    {width:6,points:[{x:34,y:93},{x:90,y:105}]},
    {width:10,points:[{x:315,y:632}]},
  ],visible),{left:31,top:91,width:299,height:549});
});
