import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PREFS, clearPrefs, loadPrefs, savePrefs} from '../src/prefs.js';

function storage() {
  const map = new Map();
  return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,v),
    removeItem:k=>map.delete(k),get size(){return map.size},has:k=>map.has(k)};
}

test('prefs round trip, clamping and reset', () => {
  const s = storage();
  assert.deepEqual(loadPrefs(s), DEFAULT_PREFS);
  savePrefs({...DEFAULT_PREFS,fontSize:26,background:'beige'}, s);
  assert.deepEqual(loadPrefs(s), {...DEFAULT_PREFS,fontSize:26,background:'beige'});
  savePrefs({...DEFAULT_PREFS,fontSize:99,lineHeight:'weird',rate:'turbo'}, s);
  const clamped = loadPrefs(s);
  assert.equal(clamped.fontSize,32);
  assert.equal(clamped.lineHeight,DEFAULT_PREFS.lineHeight);
  assert.equal(clamped.rate,'normal');
  clearPrefs(s);
  assert.deepEqual(loadPrefs(s), DEFAULT_PREFS);
});

test('prefs survive malformed storage without throwing', () => {
  const broken = {getItem:()=>'{',setItem(){},removeItem(){}};
  assert.deepEqual(loadPrefs(broken), DEFAULT_PREFS);
  const hostile = {getItem:()=>'{"__proto__":1}',setItem(){},removeItem(){}};
  assert.deepEqual(loadPrefs(hostile), DEFAULT_PREFS);
});
