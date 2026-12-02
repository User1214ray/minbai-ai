import assert from 'node:assert/strict';
import {chromium} from 'playwright';

// A tiny silent 16 kHz mono PCM WAV for the mocked audio host.
function wav(seconds = 0.4) {
  const frames = Math.floor(16000*seconds);
  const buffer = Buffer.alloc(44+frames*2);
  buffer.write('RIFF',0); buffer.writeUInt32LE(36+frames*2,4); buffer.write('WAVE',8);
  buffer.write('fmt ',12); buffer.writeUInt32LE(16,16); buffer.writeUInt16LE(1,20);
  buffer.writeUInt16LE(1,22); buffer.writeUInt32LE(16000,24); buffer.writeUInt32LE(32000,28);
  buffer.writeUInt16LE(2,32); buffer.writeUInt16LE(16,34);
  buffer.write('data',36); buffer.writeUInt32LE(frames*2,40);
  return buffer;
}

const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const executablePath = process.env.CHROMIUM_EXECUTABLE || undefined;
const caps = await (await fetch(base+'/api/v1/capabilities')).json();
const speech = {...caps.speech, available:true};
assert.equal(speech.selectable.length,5,'the server publishes the registry to the browser');

const init = ({recognition = true, microphone = true, blockAutoplay = false}) => {
  window.recognitionStarts = 0;
  window.mic = null;
  if (blockAutoplay) {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      if (!window.manualAudioPlayback) return Promise.reject(new DOMException('Autoplay blocked','NotAllowedError'));
      return play.call(this);
    };
  }
  if (recognition) window.SpeechRecognition = class {
    start() {window.mic = this;window.recognitionStarts++;this.onstart();}
    abort() {window.mic = null;queueMicrotask(()=>this.onend());}
  };
  else {
    Object.defineProperty(window,'SpeechRecognition',{value:undefined,configurable:true});
    Object.defineProperty(window,'webkitSpeechRecognition',{value:undefined,configurable:true});
  }
  window.SpeechSynthesisUtterance = class {constructor(text) {this.text = text;}};
  Object.defineProperty(window,'speechSynthesis',{value:{
    getVoices:()=>[{lang:'zh-CN',localService:true}],
    cancel() {},
    speak(utterance) {
      window.spoken = (window.spoken || '') + utterance.text;
      window.finishSpeech = () => {window.finishSpeech = null;utterance.onend();};
    },
  }});
  if (microphone) {
    Object.defineProperty(navigator,'mediaDevices',{value:{
      getUserMedia:async()=>({getTracks:()=>[{stop(){window.trackStopped = true;}}]}),
    },configurable:true});
    window.AudioContext = class {
      sampleRate = 48000;
      destination = {};
      constructor() {window.contexts = (window.contexts || 0)+1;}
      async resume() {}
      async close() {window.contexts--;}
      createMediaStreamSource() {return {connect(){},disconnect(){}};}
      createGain() {return {gain:{value:1},connect(){}};}
      createScriptProcessor() {
        const processor = {connect(){},disconnect(){}};
        window.feedRecording = ()=>processor.onaudioprocess({inputBuffer:{
          getChannelData:()=>new Float32Array(4096).fill(.1),
        }});
        return processor;
      }
    };
  } else {
    Object.defineProperty(navigator,'mediaDevices',{value:undefined,configurable:true});
    delete window.AudioContext;
  }
};

async function setup(browser, {recognition, microphone, explain, contextOptions, blockAutoplay} = {}) {
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,...contextOptions});
  const page = await context.newPage();
  const requests = {explain:[], synthesize:[], transcribe:[]};
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(init,{recognition, microphone, blockAutoplay});
  await page.route('**/api/v1/capabilities',route=>route.fulfill({json:{...caps,speech}}));
  await page.route('**/api/explain',async route=>{
    requests.explain.push(route.request().postDataJSON());
    if (explain) return explain(route,requests);
    if (requests.explain.length === 3) return route.fulfill({json:{status:'ok',
      plain:'利息是借钱的成本。',contextual:'本金越多，利息越多。',
      voiceDialect:'yue',spoken:'利息係借錢嗰陣要畀嘅費用。',
      dialectSources:[{term:'乜嘢',variety:'粤语',publisher:'粤典',url:'https://words.hk/zidin/%E4%B9%9C%E5%98%A2'}]}});
    return route.fulfill({json:{status:'ok',
      plain:requests.explain.length===1 ? '缓存是临时保存的数据。' : '缓存可以加快下一次访问。',
      contextual:'这可以减少重复读取。'}});
  });
  await page.route('**/api/v1/reading-speech/synthesize',route=>{
    requests.synthesize.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',url:'https://dashscope-result-test.oss-cn-beijing.aliyuncs.com/audio.wav'}});
  });
  await page.route('**/api/v1/reading-speech/transcribe',route=>{
    requests.transcribe.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',transcript:'利息係乜嘢',dialect:'yue',dialectMethod:'selected'}});
  });
  await page.route('https://dashscope-result-test.oss-cn-beijing.aliyuncs.com/**',route=>route.fulfill({
    status:200,contentType:'audio/wav',body:wav()}));
  await page.goto(base);
  await page.getByRole('button',{name:'试读一篇示例'}).click();
  return {context,page,requests,errors};
}

const browser = await chromium.launch({executablePath});
try {
  const {context,page,requests,errors} = await setup(browser,{recognition:true,microphone:true});
  // 1. 唤醒词 → 可编辑转写确认 → 回答 → 本机朗读 → 释放麦克风
  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('button',{name:'开启语音唤醒'}).click();
  await page.getByRole('button',{name:'等待唤醒'}).waitFor({timeout:5000}).catch(async error=>{
    const state = await page.locator('.reading-voice').ariaSnapshot();
    throw new Error(JSON.stringify({state,errors,micStarts:await page.evaluate(()=>window.recognitionStarts)}),{cause:error});
  });
  const speak = transcript => page.evaluate(value=>window.mic.onresult({
    resultIndex:0,results:[{isFinal:true,0:{transcript:value}}],
  }),transcript);
  await speak('随口说的话');
  assert.equal(requests.explain.length,0);
  await speak('明白 AI，给我解释一下缓存是什么意思');
  const draft = page.getByRole('textbox',{name:'向明白 AI 提问'});
  await page.getByRole('button',{name:'确认提问'}).waitFor();
  assert.equal(requests.explain.length,0,'nothing is sent before confirmation');
  assert.equal(await draft.inputValue(),'给我解释一下缓存是什么意思');
  assert.equal(await page.getByLabel('回复语音').inputValue(),'unknown','wake-word text carries no accent evidence');
  await draft.fill('缓存是什么意思');
  await page.getByRole('button',{name:'确认提问'}).click();
  await page.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  assert.equal(requests.explain[0].focus,'缓存');
  assert.ok(requests.explain[0].context.includes('缓存'));
  assert.equal(requests.explain[0].voiceDialect,undefined,'unknown leaves the default Mandarin response unchanged');
  await page.waitForFunction(()=>window.spoken?.includes('缓存'),undefined,{timeout:5000})
    .catch(async error=>{throw new Error(await page.locator('.reading-voice-bubble').innerText(),{cause:error});});
  assert.equal(await page.evaluate(()=>window.mic),null);
  await page.evaluate(()=>{while (window.finishSpeech) window.finishSpeech();});
  await page.waitForFunction(()=>window.recognitionStarts===2);
  await page.getByRole('button',{name:'收起助手'}).click();
  assert.equal(await page.evaluate(()=>window.mic),null);
  // 2. 追问保留上下文，气泡始终是普通话
  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('缓存是什么');
  await page.getByRole('button',{name:'提问',exact:true}).click();
  await page.getByText('缓存可以加快下一次访问。',{exact:true}).waitFor();
  const log = page.getByRole('log',{name:'本篇问答记录'});
  assert.equal(await log.locator('.reading-voice-turn').count(),2);
  assert.equal(await log.evaluate(el=>getComputedStyle(el).overflowY),'auto');
  assert.equal(requests.explain[1].history.length,1);
  assert.match(requests.explain[1].history[0].answer,/缓存是临时保存的数据/);
  // 3. 手动云端普通话朗读：生成 → 播放 → 停止
  await page.getByRole('button',{name:'云端中文朗读'}).click();
  await page.getByText('方言录音',{exact:true}).click();
  await page.getByRole('button',{name:'开始方言录音'}).click();
  await page.getByRole('button',{name:'完成录音'}).waitFor();
  await page.getByRole('button',{name:'生成普通话语音'}).click();
  await page.getByRole('button',{name:'播放普通话语音'}).waitFor();
  assert.deepEqual(requests.synthesize[0],{text:'缓存可以加快下一次访问。\n这可以减少重复读取。',dialect:'mandarin'});
  await page.getByRole('button',{name:'播放普通话语音'}).click();
  await page.getByRole('button',{name:'停止',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.trackStopped),true,'playback releases an active microphone');
  assert.equal(await page.evaluate(()=>window.contexts),0);
  await page.getByRole('button',{name:'停止',exact:true}).click();
  await page.getByRole('button',{name:'播放普通话语音'}).waitFor();
  // 4. 方言录音：手选优先，录音只在发送后上传，转写与方言可改
  assert.match(await page.getByRole('combobox',{name:'录音语种'}).textContent(),/粤语/);
  await page.getByLabel('录音语种').selectOption('yue');
  await page.getByRole('button',{name:'开始方言录音'}).click();
  await page.getByRole('button',{name:'完成录音'}).waitFor();
  await page.evaluate(()=>window.feedRecording());
  assert.equal(requests.transcribe.length,0,'recording stays on the device until sent');
  await page.getByRole('button',{name:'完成录音'}).click();
  await page.getByRole('button',{name:'发送转写'}).waitFor();
  assert.equal(await page.evaluate(()=>window.trackStopped),true,'microphone track released after recording');
  assert.equal(await page.evaluate(()=>window.contexts),0,'AudioContext closed after recording');
  await page.getByRole('button',{name:'发送转写'}).click();
  await page.waitForFunction(()=>document.querySelector('[aria-label="向明白 AI 提问"]').value==='利息係乜嘢');
  assert.equal(requests.transcribe[0].language,'yue');
  assert.equal(Buffer.from(requests.transcribe[0].audio,'base64').toString('ascii',0,4),'RIFF');
  assert.equal(requests.explain.length,2,'the question is not asked before confirmation');
  assert.equal(await page.getByLabel('回复语音').inputValue(),'yue');
  await page.getByLabel('回复语音').selectOption('sichuan');
  await page.getByLabel('回复语音').selectOption('yue');
  await page.getByRole('button',{name:'确认提问'}).click();
  await page.getByText('查看来源',{exact:true}).waitFor();
  assert.equal(requests.explain[2].voiceDialect,'yue');
  assert.equal(requests.explain[2].history.length,2);
  assert.equal(await page.getByText('利息係借錢嗰陣要畀嘅費用。',{exact:true}).count(),0,'the dialect script never replaces the Mandarin bubble');
  await log.getByText('查看来源',{exact:true}).click();
  assert.match(await log.getByRole('link',{name:/粤典/}).getAttribute('href'),/^https:\/\/words\.hk\/zidin/);
  assert.match(await log.getByRole('link',{name:/qwen3-asr-flash/}).getAttribute('href'),/^https:\/\/help\.aliyun\.com/);
  await page.getByRole('button',{name:'播放粤语语音'}).waitFor();
  assert.deepEqual(requests.synthesize.at(-1),{text:'利息係借錢嗰陣要畀嘅費用。',dialect:'yue'});
  await page.getByRole('button',{name:'用普通话朗读回答'}).click();
  await page.getByRole('button',{name:'生成普通话语音'}).click();
  await page.getByRole('button',{name:'播放普通话语音'}).waitFor();
  assert.equal(requests.synthesize.at(-1).dialect,'mandarin','Mandarin playback is an explicit choice');
  // 5. 停止时请求仍在进行：迟到结果不得写入
  let release;
  await page.route('**/api/explain',route=>{
    requests.explain.push(route.request().postDataJSON());
    return new Promise(resolve=>{release = ()=>route.fulfill({json:{status:'ok',plain:'迟到的回答。',contextual:'不应出现。'}}).then(resolve);});
  });
  const before = requests.explain.length;
  await page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('缓存有什么用');
  await page.getByRole('button',{name:'提问',exact:true}).click();
  await page.getByText('我看看这段是怎么讲的。').waitFor();
  await page.getByRole('button',{name:'收起助手'}).click();
  assert.equal(requests.explain.length,before+1);
  assert.equal(requests.explain[before].voiceDialect,undefined,'a typed follow-up does not inherit the preceding recording dialect');
  assert.equal(requests.explain[before].history.length,3,'clearing the reply dialect preserves conversational history');
  await page.evaluate(()=>new Promise(done=>setTimeout(done,50)));
  release();
  await page.evaluate(()=>new Promise(done=>setTimeout(done,300)));
  await page.getByRole('button',{name:'问明白 AI'}).click();
  assert.equal(await page.getByText('迟到的回答。',{exact:true}).count(),0);
  assert.equal(await log.locator('.reading-voice-turn').count(),3);
  // 6. 换文章：问答清空，语音状态归零
  await page.getByRole('button',{name:'收起助手'}).click();
  await page.goto(base);
  await page.getByRole('button',{name:'试读一篇示例'}).click();
  await page.getByRole('button',{name:'问明白 AI'}).click();
  assert.equal(await log.count(),0,'a new article starts a new conversation');
  assert.equal(await page.evaluate(()=>window.mic),null);
  assert.deepEqual(errors,[]);
  await context.close();

  // 7. 合成失败：文字先到，普通话播报由用户主动选择
  const failed = await setup(browser,{recognition:true,microphone:true});
  await failed.page.route('**/api/v1/reading-speech/synthesize',route=>route.fulfill({
    status:502,json:{status:'error',kind:'service',message:'云端语音暂不可用，请稍后重试；文字提问不受影响。'}}));
  await failed.page.route('**/api/v1/reading-speech/transcribe',route=>route.fulfill({
    json:{status:'ok',transcript:'利息係乜嘢',dialect:'yue',dialectMethod:'audio'}}));
  const answer = route=>route.fulfill({json:{status:'ok',
    plain:'利息是借钱的成本。',contextual:'本金越多，利息越多。',voiceDialect:'yue',spoken:'利息係借錢嘅成本。'}});
  await failed.page.route('**/api/explain',answer);
  await failed.page.getByRole('button',{name:'问明白 AI'}).click();
  await failed.page.getByText('方言录音',{exact:true}).click();
  await failed.page.getByRole('button',{name:'开始方言录音'}).click();
  await failed.page.getByRole('button',{name:'完成录音'}).waitFor();
  await failed.page.evaluate(()=>window.feedRecording());
  await failed.page.getByRole('button',{name:'完成录音'}).click();
  await failed.page.getByRole('button',{name:'发送转写'}).click();
  await failed.page.getByRole('button',{name:'确认提问'}).waitFor();
  assert.equal(await failed.page.getByLabel('回复语音').inputValue(),'yue','audio-based detection preselects the variety');
  await failed.page.getByRole('button',{name:'确认提问'}).click();
  await failed.page.getByText('利息是借钱的成本。',{exact:true}).waitFor();
  await failed.page.getByText('云端语音暂不可用，请稍后重试；文字提问不受影响。').waitFor();
  assert.equal(await failed.page.getByRole('button',{name:'用普通话朗读回答'}).count(),1);
  assert.equal(await failed.page.getByRole('button',{name:'生成粤语语音'}).count(),1,'the reader can retry');
  // 8. 断网：区分提示，恢复后可用
  await failed.page.unroute('**/api/explain');
  await failed.context.setOffline(true);
  await failed.page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('本金是什么');
  await failed.page.getByRole('button',{name:'提问',exact:true}).click();
  await failed.page.getByText('暂时无法连接解释服务。').waitFor();
  assert.equal(await failed.page.getByRole('textbox',{name:'向明白 AI 提问'}).inputValue(),'本金是什么','the typed question is kept for retry');
  await failed.context.setOffline(false);
  await failed.page.route('**/api/explain',answer);
  await failed.page.getByRole('button',{name:'提问',exact:true}).click();
  await failed.page.getByText('利息是借钱的成本。',{exact:true}).nth(1).waitFor();
  assert.deepEqual(failed.errors,[]);
  await failed.context.close();

  // 9. 无浏览器识别、无麦克风：文字独立可用
  const text = await setup(browser,{recognition:false,microphone:false});
  await text.page.getByRole('button',{name:'问明白 AI'}).click();
  await text.page.getByText('此浏览器可用文字提问。').waitFor();
  await text.page.getByText('方言录音',{exact:true}).click();
  await text.page.getByText('此浏览器没有可用的录音功能，可以直接打字提问。').waitFor();
  assert.equal(await text.page.getByRole('button',{name:'开启语音唤醒'}).count(),0);
  await text.page.getByRole('textbox',{name:'向明白 AI 提问'}).fill('缓存是什么');
  await text.page.getByRole('button',{name:'提问',exact:true}).click();
  await text.page.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  assert.equal(text.requests.explain.length,1);
  assert.deepEqual(text.errors,[]);
  await text.context.close();

  // 10. 纯键盘走完方言录音与提问
  const keyboard = await setup(browser,{recognition:false,microphone:true});
  const kp = keyboard.page;
  await kp.getByRole('button',{name:'问明白 AI'}).focus();
  await kp.keyboard.press('Enter');
  await kp.waitForFunction(()=>document.activeElement?.id==='reading-voice-panel');
  async function tabTo(name, limit = 30) {
    for (let i = 0;i < limit;i++) {
      const label = await kp.evaluate(()=>document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '');
      if (label.trim().startsWith(name)) return;
      await kp.keyboard.press('Tab');
    }
    throw new Error('keyboard never reached '+name);
  }
  await tabTo('标注当前屏幕');
  await tabTo('方言录音');
  await kp.keyboard.press('Enter');
  await tabTo('录音语种');
  await kp.keyboard.press('ArrowDown');
  await tabTo('开始方言录音');
  await kp.keyboard.press('Enter');
  await tabTo('完成录音');
  await kp.evaluate(()=>window.feedRecording());
  await kp.keyboard.press('Enter');
  await tabTo('发送转写');
  await kp.keyboard.press('Enter');
  await kp.waitForFunction(()=>document.querySelector('[aria-label="向明白 AI 提问"]').value==='利息係乜嘢');
  await tabTo('向明白 AI 提问');
  await kp.keyboard.press('Enter');
  await kp.getByText('缓存是临时保存的数据。',{exact:false}).waitFor();
  assert.equal(keyboard.requests.transcribe[0].language,'yue','ArrowDown selects Cantonese');
  assert.deepEqual(keyboard.errors,[]);
  await keyboard.context.close();

  // 11. 自动播放被拦：给出具名播放按钮
  {
    const blocked = await setup(browser,{recognition:true,microphone:true,blockAutoplay:true});
    await blocked.page.route('**/api/v1/reading-speech/transcribe',route=>route.fulfill({
      json:{status:'ok',transcript:'利息係乜嘢',dialect:'yue',dialectMethod:'selected'}}));
    await blocked.page.route('**/api/explain',route=>route.fulfill({json:{status:'ok',
      plain:'利息是借钱的成本。',contextual:'本金越多，利息越多。',voiceDialect:'yue',spoken:'利息係借錢嘅成本。'}}));
    await blocked.page.getByRole('button',{name:'问明白 AI'}).click();
    await blocked.page.getByText('方言录音',{exact:true}).click();
    await blocked.page.getByLabel('录音语种').selectOption('yue');
    await blocked.page.getByRole('button',{name:'开始方言录音'}).click();
    await blocked.page.getByRole('button',{name:'完成录音'}).waitFor();
    await blocked.page.evaluate(()=>window.feedRecording());
    await blocked.page.getByRole('button',{name:'完成录音'}).click();
    await blocked.page.getByRole('button',{name:'发送转写'}).click();
    await blocked.page.getByRole('button',{name:'确认提问'}).click();
    await blocked.page.getByRole('button',{name:'播放粤语语音'}).waitFor();
    await blocked.page.getByText('浏览器拦住了自动播放，请点「播放粤语语音」。').waitFor();
    await blocked.page.evaluate(()=>{window.manualAudioPlayback = true;});
    await blocked.page.getByRole('button',{name:'播放粤语语音'}).click();
    await blocked.page.getByRole('button',{name:'停止',exact:true}).waitFor();
    assert.deepEqual(blocked.errors,[]);
    await blocked.context.close();
  }

  // The current audio is submitted independently. An unsupported accent requires review and stays text-only.
  const direct = await setup(browser,{recognition:false,microphone:true,explain:(route,requests)=>{
    const answer = [
      {plain:'缓存是临时保存的数据。',voiceDialect:'yue',spoken:'快取係暫時儲存嘅資料。'},
      {plain:'缓存可以加快下一次访问。'},
      {plain:'这里在说明缓存的用途。'},
    ][requests.explain.length-1];
    return route.fulfill({json:{status:'ok',...answer}});
  }});
  const dp = direct.page;
  const recordings = [];
  await dp.route('**/api/v1/reading-speech/understand',route=>{
    recordings.push(route.request().postDataJSON());
    return route.fulfill({json:recordings.length === 1 ? {
      status:'ok',transcript:'缓存是什么意思',dialect:'yue',dialectMethod:'audio',requiresReview:false,textOnly:false,
    } : {
      status:'ok',transcript:recordings.length === 2 ? '缓存有什么用' : '这个是什么意思',
      dialect:'unknown',dialectMethod:'audio',requiresReview:true,textOnly:true,
      note:'韶关客家话理解仍在试用。请先核对问题，目前默认文字回答。',
    }});
  });
  await dp.getByRole('button',{name:'问明白 AI'}).click();
  async function recordQuestion(language, count) {
    const details = dp.locator('details').filter({has:dp.getByText('方言录音',{exact:true})});
    const start = details.getByRole('button',{name:'开始方言录音'});
    if (!await start.isVisible()) await details.getByText('方言录音',{exact:true}).click();
    await details.getByLabel('录音语种').selectOption(language);
    await start.click();
    await details.getByRole('button',{name:'完成录音'}).waitFor();
    await dp.evaluate(()=>window.feedRecording());
    await details.getByRole('button',{name:'完成录音'}).click();
    assert.equal(recordings.length,count,'no audio is sent before explicit submission');
    await details.getByRole('button',{name:'发送录音并提问'}).click();
  }
  const firstSpeech = dp.waitForResponse(response=>response.url().endsWith('/api/v1/reading-speech/synthesize'));
  await recordQuestion('yue',0);
  await dp.getByText('缓存是临时保存的数据。',{exact:true}).waitFor();
  assert.equal(direct.requests.explain[0].voiceDialect,'yue');
  await firstSpeech;
  await recordQuestion('hakka-shaoguan',1);
  await dp.getByRole('button',{name:'确认提问'}).waitFor();
  assert.equal(await dp.getByLabel('回复语音').inputValue(),'unknown');
  assert.ok(await dp.getByText(/韶关客家话理解仍在试用/).isVisible());
  assert.equal(direct.requests.explain.length,1,'unconfirmed audio does not generate an answer');
  await dp.getByRole('button',{name:'确认提问'}).click();
  await dp.getByText('缓存可以加快下一次访问。',{exact:true}).waitFor();
  assert.equal(direct.requests.explain[1].history.length,1);
  assert.equal(direct.requests.explain[1].voiceDialect,undefined);
  assert.equal(await dp.evaluate(()=>window.spoken),undefined,'unsupported voice does not autoplay in Mandarin');
  assert.deepEqual(direct.requests.synthesize.map(item=>item.dialect),['yue']);
  await recordQuestion('hakka-shaoguan',2);
  await dp.getByRole('button',{name:'确认提问'}).click();
  await dp.getByText('不用画笔，选择段落',{exact:true}).click();
  await dp.getByRole('button',{name:'解释所选段落'}).click();
  await dp.getByText('这里在说明缓存的用途。',{exact:true}).waitFor();
  assert.equal(await dp.evaluate(()=>window.spoken),undefined,'text-only also applies to the screen marker path');
  assert.deepEqual(recordings.map(item=>item.language),['yue','hakka-shaoguan','hakka-shaoguan']);
  assert.ok(recordings.every(item=>Buffer.from(item.audio,'base64').toString('ascii',0,4)==='RIFF'));
  assert.equal(direct.requests.transcribe.length,0);
  assert.deepEqual(direct.errors,[]);
  await direct.context.close();
  console.log('Reading assistant: wake word, confirmation, history, narration, cancellation, accessibility and per-turn direct audio questions passed.');
} finally {
  await browser.close();
}
