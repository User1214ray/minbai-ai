import React, {useEffect, useRef, useState} from 'react';
import {postJSON} from './assist.js';
import {recordWav} from './recordWav.js';
import {speechSources} from './readingVoiceSources.js';

function providerLink(source) {
  return <a href={source.url} target="_blank" rel="noreferrer">{source.publisher}</a>;
}

export function CloudNarration({answer,onStart}) {
  const [url,setUrl] = useState('');
  const [notice,setNotice] = useState('');
  const pending = useRef(null);
  const player = useRef(null);
  useEffect(()=>{
    function hidden() {if (document.hidden) player.current?.pause();}
    document.addEventListener('visibilitychange',hidden);
    return ()=>{pending.current?.abort();document.removeEventListener('visibilitychange',hidden);};
  },[]);
  async function generate() {
    onStart();
    const request = new AbortController();
    pending.current = request;
    setNotice('正在生成中文语音…');
    const result = await postJSON('/api/v1/reading-speech/synthesize',
      {text:Array.from(answer).slice(0,600).join('')},{signal:request.signal});
    if (request.signal.aborted) return;
    pending.current = null;
    if (result.status === 'ok') {setUrl(result.url);setNotice('语音已生成，点播放收听。');}
    else setNotice(result.message);
  }
  return <div className="reading-voice-cloud">
    {url ? <audio controls ref={player} src={url} aria-label="播放云端中文朗读" onPlay={onStart}
      onError={()=>{setUrl('');setNotice('语音地址已失效，可重新生成。');}}/>
      : <button type="button" disabled={Boolean(pending.current)} onClick={generate}>云端中文朗读</button>}
    {notice && <p className="reading-voice-hint" role="status">{notice}</p>}
    {(url || notice) && <p className="reading-voice-hint">朗读服务 {providerLink(speechSources.tts)}</p>}
  </div>;
}

export default function CloudReadingSpeech({onTranscript,onStart}) {
  const [language,setLanguage] = useState('auto');
  const [phase,setPhase] = useState('idle');
  const [notice,setNotice] = useState('');
  const recording = useRef(null);
  const audio = useRef('');
  const pending = useRef(null);
  function reset() {
    recording.current?.();
    recording.current = null;
    audio.current = '';
    pending.current?.abort();
    pending.current = null;
  }
  useEffect(()=>{
    function hidden() {
      if (document.hidden) {reset();setPhase('idle');setNotice('');}
    }
    document.addEventListener('visibilitychange',hidden);
    return ()=>{document.removeEventListener('visibilitychange',hidden);reset();};
  },[]);
  if (!globalThis.navigator?.mediaDevices?.getUserMedia || !(globalThis.AudioContext || globalThis.webkitAudioContext)) return null;
  function start() {
    onStart();
    setNotice('');
    setPhase('starting');
    recording.current = recordWav(()=>setPhase('recording'),encoded=>{
      recording.current = null;
      audio.current = encoded;
      setPhase('ready');
    },message=>{recording.current=null;setNotice(message);setPhase('idle');});
  }
  async function send() {
    const request = new AbortController();
    pending.current = request;
    setPhase('sending');
    const result = await postJSON('/api/v1/reading-speech/transcribe',
      {audio:audio.current,language},{signal:request.signal});
    if (request.signal.aborted) return;
    pending.current = null;
    if (result.status === 'ok') {
      audio.current = '';
      setPhase('idle');
      onTranscript(result.transcript);
      setNotice('转写已填入输入框，确认后再提问。');
    } else {
      setPhase('ready');
      setNotice(result.message);
    }
  }
  return <details className="reading-voice-cloud">
    <summary>方言录音</summary>
    <p className="reading-voice-hint">录音最长 12 秒。点「发送转写」后才发给阿里云，转写文字可修改。</p>
    <p className="reading-voice-hint">转写服务 {providerLink(speechSources.asr)}</p>
    <div className="reading-voice-actions">
      <select aria-label="录音语种" value={language} disabled={phase==='sending'} onChange={event=>setLanguage(event.target.value)}>
        <option value="auto">自动识别</option>
        <option value="zh">中文（普通话、四川话、闽南话、吴语）</option>
        <option value="yue">粤语</option>
      </select>
      {phase==='idle' && <button type="button" onClick={start}>开始录音</button>}
      {phase==='starting' && <span role="status">正在开启麦克风…</span>}
      {phase==='recording' && <button type="button" onClick={()=>recording.current?.(true)}>完成录音</button>}
      {phase==='ready' && <button type="button" onClick={send}>发送转写</button>}
      {phase==='sending' && <span role="status">正在转写…</span>}
      {phase!=='idle' && <button type="button" onClick={()=>{reset();setPhase('idle');setNotice('');}}>取消录音</button>}
    </div>
    {notice && <p className="reading-voice-hint" role="status">{notice}</p>}
  </details>;
}
