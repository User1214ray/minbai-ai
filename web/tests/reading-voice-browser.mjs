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
    Object.defineProperty(navigator,'mediaDevices',{value:{
      getUserMedia:async()=>({getTracks:()=>[{stop(){window.trackStopped=true;}}]}),
    }});
    window.AudioContext = class {
      sampleRate = 48000;
      destination = {};
      async resume() {}
      async close() {}
      createMediaStreamSource() {return {connect(){},disconnect(){}};}
      createScriptProcessor() {
        const processor = {connect(){},disconnect(){}};
        window.feedRecording = ()=>processor.onaudioprocess({inputBuffer:{
          getChannelData:()=>new Float32Array(4096).fill(.1),
        }});
        return processor;
      }
    };
  });
  const requests = [];
  const recordings = [];
  const narration = [];
  await page.route('**/api/explain', route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',
      plain:requests.length===1 ? '缓存是临时保存的数据。' : '可以把它想成手边常用的书。',
      contextual:'这可以减少重复读取。',
      ...(requests.length===3 ? {voiceDialect:'yue',spoken:'利息係借錢嗰陣要畀嘅費用。'} : {}),
      dialectSources:requests.length===3 ? [{
        term:'乜嘢',variety:'粤语',publisher:'粤典',url:'https://words.hk/zidin/%E4%B9%9C%E5%98%A2',
      }] : []}});
  });
  await page.route('**/api/v1/capabilities',route=>route.fulfill({json:{status:'ok',cloudSpeech:true}}));
  await page.route('**/api/v1/reading-speech/synthesize',route=>{
    narration.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',url:'https://dashscope-result-test.oss-cn-beijing.aliyuncs.com/audio.wav'}});
  });
  await page.route('**/api/v1/reading-speech/transcribe',route=>{
    recordings.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',transcript:'利息係乜嘢',dialect:'yue',dialectMethod:'selected'}});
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
  await page.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  await page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('它有什么用');
  await page.getByRole('button',{name:'提问',exact:true}).click();
  await page.getByText('可以把它想成手边常用的书。',{exact:false}).waitFor();
  const log = page.getByRole('log',{name:'本篇问答记录'});
  assert.equal(await log.locator('.reading-voice-turn').count(),2);
  assert.equal(await log.evaluate(el=>getComputedStyle(el).overflowY),'auto');
  assert.equal(requests.length,2);
  assert.equal(requests[1].focus,'缓存');
  assert.equal(requests[1].history.length,1);
  assert.match(requests[1].history[0].answer,/缓存是临时保存的数据/);
  await page.getByRole('button',{name:'云端中文朗读'}).click();
  await page.getByText('语音已生成，点播放收听。').waitFor();
  assert.equal(await page.evaluate(()=>window.recognitionStarts),2);
  await page.getByText('方言录音',{exact:true}).click();
  await page.getByLabel('录音语种').selectOption('yue');
  await page.getByRole('button',{name:'开始录音'}).click();
  await page.getByRole('button',{name:'完成录音'}).waitFor();
  await page.evaluate(()=>window.feedRecording());
  await page.getByRole('button',{name:'完成录音'}).click();
  assert.equal(recordings.length,0);
  assert.equal(await page.evaluate(()=>window.trackStopped),true);
  await page.getByRole('button',{name:'发送转写'}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="向明白 AI 提问"]').value==='利息係乜嘢');
  assert.equal(recordings[0].language,'yue');
  assert.equal(Buffer.from(recordings[0].audio,'base64').toString('ascii',0,4),'RIFF');
  assert.equal(requests.length,2);
  assert.equal(await page.getByLabel('回复语音').inputValue(),'yue');
  await page.getByRole('button',{name:'提问',exact:true}).click();
  await log.getByText('查看来源',{exact:true}).click();
  assert.match(await log.getByRole('link',{name:/粤典/}).getAttribute('href'),/^https:\/\/words\.hk\/zidin\//);
  assert.match(await log.getByRole('link',{name:/Qwen3-ASR-Flash/}).getAttribute('href'),/^https:\/\/help\.aliyun\.com\//);
  assert.equal(requests.length,3);
  await page.getByText('语音已生成，点播放收听。').waitFor();
  assert.deepEqual(narration.at(-1),{text:'利息係借錢嗰陣要畀嘅費用。',dialect:'yue'});
  assert.equal(requests[2].voiceDialect,'yue');
  assert.equal(await log.getByText('利息係借錢嗰陣要畀嘅費用。').count(),0);
  console.log('Reading assistant: wake word, narration, transcript history, follow-up context and cloud playback passed.');
} finally {
  await browser.close();
}
