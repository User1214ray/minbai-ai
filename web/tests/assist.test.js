import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cropRect, fullRect, postJSON, validateScreenshot} from '../src/assist.js';
import {createRecognizer, speechErrorMessage} from '../src/speech.js';

test('screenshot validation only accepts bounded PNG or JPEG files', () => {
  assert.equal(validateScreenshot(new File(['x'],'a.png',{type:'image/png'})).status,'ok');
  assert.equal(validateScreenshot(new File(['x'],'a.svg',{type:'image/svg+xml'})).status,'error');
  assert.equal(validateScreenshot(null).status,'error');
  const big = new File([new Uint8Array(13*1024*1024)],'big.png',{type:'image/png'});
  assert.equal(validateScreenshot(big).status,'error');
});

test('crop stays inside the frame and ignores tiny accidental drags', () => {
  assert.deepEqual(cropRect({x:10,y:10},{x:110,y:60},200,100),{x:10,y:10,width:100,height:50});
  assert.deepEqual(cropRect({x:190,y:90},{x:150,y:120},200,100),{x:150,y:90,width:40,height:10});
  assert.equal(cropRect({x:5,y:5},{x:7,y:7},200,100),null);
  assert.equal(cropRect(null,{x:7,y:7},200,100),null);
  assert.deepEqual(fullRect(20,10),{x:0,y:0,width:20,height:10});
});

test('assistant posts only the approved payload and returns errors as values', async () => {
  let body;
  const ok = {status:'ok',action:'answer',plain:'说明',contextual:'解释'};
  assert.deepEqual(await postJSON('/api/v1/commands',{command:'解释',focus:'缓存',context:'缓存',private:'x'},
    {fetcher:async (_url,init)=>{body=JSON.parse(init.body);return Response.json(ok);}}),ok);
  assert.equal(body.private,'x');
  assert.equal((await postJSON('/api/v1/commands',{command:'x'},{fetcher:async()=>Response.json({}, {status:429})})).status,'error');
  const controller = new AbortController();
  controller.abort();
  const aborted = await postJSON('/api/v1/commands',{command:'x'},{signal:controller.signal,fetcher:async()=>{throw new Error('aborted');}});
  assert.match(aborted.message,/中止/);
});

test('speech recognition is optional and maps final transcripts once', () => {
  assert.equal(createRecognizer({Recognition:null}),null);
  const instances = [];
  class Fake {
    constructor(){instances.push(this);}
    start(){this.started=true;}
    stop(){this.stopped=true;}
  }
  const finals = [], errors = [];
  let ended = 0;
  const recognizer = createRecognizer({Recognition:Fake,onFinal:value=>finals.push(value),
    onError:value=>errors.push(value),onEnd:()=>{ended+=1;}});
  recognizer.start();
  assert.equal(instances[0].lang,'zh-CN');
  assert.equal(instances[0].continuous,false);
  instances[0].onresult({resultIndex:0,results:[{isFinal:false,0:{transcript:'解释'}},{isFinal:true,0:{transcript:'这段话'}}]});
  assert.deepEqual(finals,['这段话']);
  instances[0].onerror({error:'not-allowed'});
  instances[0].onerror({error:'aborted'});
  instances[0].onend();
  recognizer.stop();
  assert.equal(errors.length,1);
  assert.match(errors[0],/权限/);
  assert.equal(ended,1);
  assert.equal(instances[0].stopped,true);
  assert.match(speechErrorMessage('no-speech'),/声音/);
});
