import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const browser = process.env.READER_TEST_BROWSER === 'webkit'
  ? await webkit.launch()
  : await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page = await context.newPage();
  await page.addInitScript(()=>{
    window.recognitionStarts = 0;
    window.SpeechRecognition = class {
      start() {window.mic = this;window.recognitionStarts++;this.onstart();}
      abort() {window.mic = null;queueMicrotask(()=>this.onend());}
    };
    window.SpeechSynthesisUtterance = class {
      constructor(text) {this.text = text;}
    };
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{lang:'zh-CN',localService:true}],
      cancel() {},
      speak(utterance) {
        window.spoken = (window.spoken || '') + utterance.text;
        window.finishSpeech = () => {window.finishSpeech = null;utterance.onend();};
      },
    }});
  });
  const requests = [];
  await page.route('**/api/explain', route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',plain:'缓存是临时保存的数据。',contextual:'这可以减少重复读取。'}});
  });
  await page.goto(process.env.READER_TEST_URL || 'http://127.0.0.1:8091');
  await page.getByRole('button',{name:'试读一篇示例'}).click();
  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('button',{name:'开启语音唤醒'}).click();
  await page.getByRole('button',{name:'等待唤醒'}).waitFor();
  const speak = transcript => page.evaluate(value=>window.mic.onresult({
    resultIndex:0,results:[{isFinal:true,0:{transcript:value}}],
  }),transcript);
  await speak('随口说的话');
  assert.equal(requests.length,0);
  await speak('明白 AI，给我解释一下缓存是什么意思');
  await page.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  assert.equal(requests[0].focus,'缓存');
  assert.ok(requests[0].context.includes('缓存'));
  assert.match(requests[0].question,/缓存是什么意思/);
  await page.waitForFunction(()=>window.spoken?.includes('缓存'),undefined,{timeout:5000})
    .catch(async error=>{
      throw new Error(await page.locator('.reading-voice-bubble').innerText(),{cause:error});
    });
  assert.equal(await page.evaluate(()=>window.mic),null);
  await page.evaluate(()=>{while (window.finishSpeech) window.finishSpeech();});
  await page.waitForFunction(()=>window.recognitionStarts===2);
  await page.getByRole('button',{name:'收起助手'}).click();
  assert.equal(await page.evaluate(()=>window.mic),null);
  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('缓存是什么');
  await page.getByRole('button',{name:'提问',exact:true}).click();
  await page.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  assert.equal(requests.length,2);
  assert.equal(await page.evaluate(()=>window.recognitionStarts),2);
  console.log('Reading assistant: wake word, bounded excerpt, narration, microphone release and typed fallback passed.');
} finally {
  await browser.close();
}
