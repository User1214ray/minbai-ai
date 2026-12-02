import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';

const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const physical = process.env.READER_TEST_PHYSICAL_MIC === '1';
const appModule = await readFile(new URL('../src/recordWav.js',import.meta.url),'utf8');
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_EXECUTABLE || undefined,
  headless:!physical,
  args:physical ? [] : ['--use-fake-device-for-media-stream'],
});

try {
  const context = await browser.newContext({permissions:['microphone']});
  const page = await context.newPage();
  await page.route(base+'/__recording_test__',route=>route.fulfill({contentType:'text/html',body:'<button>Record</button>'}));
  await page.route(base+'/__recording_module__.js',route=>route.fulfill({contentType:'application/javascript',body:appModule}));
  await page.goto(base+'/__recording_test__');
  await page.evaluate(async()=>{
    const {recordWav} = await import('/__recording_module__.js');
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    let tracks = [];
    navigator.mediaDevices.getUserMedia = async constraints=>{
      const stream = await getUserMedia(constraints);
      tracks = stream.getTracks();
      return stream;
    };
    document.querySelector('button').onclick = ()=>{
      window.recordingResult = new Promise(resolve=>{
        const stop = recordWav(()=>setTimeout(()=>stop(true),2000),(encoded,path)=>{
          const raw = Uint8Array.from(atob(encoded),char=>char.charCodeAt(0));
          const view = new DataView(raw.buffer);
          resolve({path,bytes:raw.length,rate:view.getUint32(24,true),channels:view.getUint16(22,true),
            bits:view.getUint16(34,true),closed:tracks.every(track=>track.readyState==='ended')});
        },error=>resolve({error}));
      });
    };
  });
  await page.getByRole('button',{name:'Record'}).click();
  const result = await page.evaluate(()=>Promise.race([
    window.recordingResult,new Promise(resolve=>setTimeout(()=>resolve({error:'timeout'}),10000)),
  ]));
  console.log(JSON.stringify({input:physical ? 'physical' : 'virtual',chromium:browser.version(),...result}));
  assert.equal(result.path,'worklet');
  assert.equal(result.rate,16000);
  assert.equal(result.channels,1);
  assert.equal(result.bits,16);
  assert.ok(result.bytes >= 8044 && result.closed);
} finally {
  await browser.close();
}
