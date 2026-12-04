import assert from 'node:assert/strict';
import {test} from 'node:test';
import {encodeWav,maxRecordingSeconds,recorderAvailable,recorderErrorMessage,workletSupported} from '../src/recordWav.js';
import {methodNote,providerLabel,providerSource,recordingOptions,replyVoiceOptions,UNKNOWN} from '../src/speechConfig.js';

const speech = {
  available:true,
  providers:{
    asr:{vendor:'阿里云百炼 / Alibaba Cloud',model:'qwen3-asr-flash',url:'https://help.aliyun.com/asr'},
    dialectId:{vendor:'阿里云百炼 / Alibaba Cloud',model:'qwen3-omni-flash',url:'https://help.aliyun.com/omni'},
    tts:{vendor:'阿里云百炼 / Alibaba Cloud',model:'qwen3-tts-flash',url:'https://help.aliyun.com/tts'},
  },
  selectable:['mandarin','yue','sichuan','hokkien','wuu'],
  speakable:['mandarin','yue','sichuan','hokkien','wuu'],
  dialects:[
    {id:'mandarin',name:'普通话',capabilities:{tts:{status:'prototype'},asr:{status:'pending'}},voice:'Cherry'},
    {id:'yue',name:'粤语',capabilities:{tts:{status:'prototype'},asr:{status:'prototype'}},voice:'Rocky'},
    {id:'sichuan',name:'四川话',capabilities:{tts:{status:'pending'},asr:{status:'pending'}},voice:'Eric'},
    {id:'beijing',name:'北京话',capabilities:{tts:{status:'pending'},asr:{status:'pending'}},voice:'Dylan'},
  ],
};

test('recording is encoded as bounded mono PCM WAV at 16 kHz',()=>{
  const bytes = encodeWav(new Float32Array(48_000*13).fill(.5),48_000);
  const view = new DataView(bytes.buffer);
  assert.equal(maxRecordingSeconds,12);
  assert.equal(new TextDecoder().decode(bytes.subarray(0,4)),'RIFF');
  assert.equal(new TextDecoder().decode(bytes.subarray(8,12)),'WAVE');
  assert.equal(view.getUint16(20,true),1,'PCM');
  assert.equal(view.getUint16(22,true),1,'mono');
  assert.equal(view.getUint32(24,true),16000);
  assert.equal(view.getUint16(34,true),16);
  assert.equal(view.getUint32(40,true),12*16000*2);
  assert.equal(view.getUint32(4,true)+8,bytes.length,'RIFF length matches');
  assert.equal(view.getInt16(44,true),16383);
});

test('recording paths and errors are reported honestly',()=>{
  const prior = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = class {};
  class WithWorklet {}
  WithWorklet.prototype.audioWorklet = {};
  class WithoutWorklet {}
  assert.equal(workletSupported(WithWorklet),true);
  assert.equal(workletSupported(WithoutWorklet),false);
  if (prior) globalThis.AudioWorkletNode = prior;
  else delete globalThis.AudioWorkletNode;
  assert.equal(recorderAvailable({mediaDevices:{getUserMedia(){}}},class {}),true);
  assert.equal(recorderAvailable({},class {}),false);
  assert.match(recorderErrorMessage({name:'NotAllowedError'}),/权限被拒绝/);
  assert.match(recorderErrorMessage({name:'NotFoundError'}),/没有找到麦克风/);
  assert.match(recorderErrorMessage({name:'NotReadableError'}),/占用/);
  assert.match(recorderErrorMessage({}),/再试一次/);
});

test('the browser reads every dialect choice from the server capability config',()=>{
  assert.deepEqual(replyVoiceOptions(speech).map(option=>option.value),[UNKNOWN,'mandarin','yue','sichuan','beijing']);
  assert.match(replyVoiceOptions(speech)[3].label,/待验证/);
  assert.match(replyVoiceOptions(speech)[4].label,/待验证/);
  assert.deepEqual(recordingOptions(speech).map(option=>option.value),['auto','yue','sichuan','hokkien','wuu']);
  assert.equal(providerLabel(speech.providers.asr),'阿里云百炼 · qwen3-asr-flash');
  assert.equal(providerSource(speech,'tts').url,'https://help.aliyun.com/tts');
  assert.equal(providerSource({},'tts'),null);
  assert.match(methodNote('lexicon'),/推测/);
  assert.match(methodNote('mixed'),/不止一种话/);
  assert.match(methodNote('audio'),/手动纠正/);
});
