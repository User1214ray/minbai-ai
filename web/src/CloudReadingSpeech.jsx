import React, {useEffect, useRef, useState} from 'react';
import {postJSON} from './assist.js';
import {recordWav, recorderAvailable} from './recordWav.js';
import {providerSource, recordingOptions} from './speechConfig.js';

function ProviderLink({source}) {
  return source && <a href={source.url} target="_blank" rel="noreferrer">{source.publisher}</a>;
}

/**
 * 方言口语稿或普通话文字的云端朗读。自动播放被浏览器拦下时给具名播放按钮；
 * 停止或卸载时中止请求、暂停并释放播放器。
 */
export function CloudNarration({speech, dialect='mandarin', text, auto=false, onStart, controlRef, onEnd}) {
  const name = dialect === 'mandarin' ? '普通话' : speech?.dialects?.find(item=>item.id===dialect)?.name || '方言';
  const [url,setUrl] = useState('');
  const [phase,setPhase] = useState('idle');
  const [notice,setNotice] = useState('');
  const pending = useRef(null);
  const player = useRef(null);
  const attempted = useRef(false);
  const phaseRef = useRef('idle');
  phaseRef.current = phase;
  const started = useRef(onStart);
  const ended = useRef(onEnd);
  started.current = onStart;
  ended.current = onEnd;
  const label = name+'语音';
  useEffect(()=>{
    function release() {
      pending.current?.abort();
      pending.current = null;
      player.current?.pause();
      const audio = player.current;
      if (audio) {audio.removeAttribute('src');audio.load();}
      setPhase('idle');setUrl('');setNotice('');
    }
    controlRef.current = {release, pause() {
      player.current?.pause();
      setPhase(player.current?.getAttribute('src') ? 'ready' : phaseRef.current);
    }};
    return ()=>{controlRef.current = null;release();};
  },[controlRef]);
  useEffect(()=>{
    if (auto && !attempted.current) {attempted.current = true;void generate(true);}
  },[auto]);
  useEffect(()=>{
    if (url && attempted.current) void play(true);
  },[url]);
  useEffect(()=>{
    if (phase !== 'playing') return;
    function hidden() {if (document.hidden) stopPlayback();}
    document.addEventListener('visibilitychange',hidden);
    return ()=>document.removeEventListener('visibilitychange',hidden);
  },[phase]);
  async function generate(automatic = false) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setNotice('');
    setPhase('preparing');
    const result = await postJSON('/api/v1/reading-speech/synthesize',
      {text:Array.from(text).slice(0,600).join(''),dialect},{signal:request.signal,timeout:40000});
    if (request.signal.aborted) return;
    pending.current = null;
    if (result.status === 'ok') {setUrl(result.url);setPhase('ready');if (!automatic) setNotice('语音已生成，点播放收听。');}
    else {
      setPhase('failed');
      setNotice(result.message || '云端朗读暂不可用。');
      ended.current?.();
    }
  }
  async function play(automatic = false) {
    const audio = player.current;
    if (!audio) return;
    started.current?.();
    try {
      await audio.play();
      setPhase('playing');
      setNotice(automatic ? '' : '正在播放。');
    } catch (error) {
      if (automatic && error?.name === 'NotAllowedError') {
        setPhase('blocked');
        setNotice('浏览器拦住了自动播放，请点「播放'+label+'」。');
      } else if (error?.name !== 'AbortError') {
        setPhase('failed');
        setNotice('这段语音无法播放，可以重新生成，或先阅读文字。');
      }
    }
  }
  function stopPlayback() {
    const audio = player.current;
    if (audio) audio.pause();
    setPhase(url ? 'ready' : 'idle');
    setNotice('已停止。');
  }
  const busy = phase === 'preparing';
  return <div className="reading-voice-cloud">
    <audio ref={player} src={url || undefined} preload="none" aria-label={label}
      onEnded={()=>{setPhase('ready');setNotice('播放完毕。');ended.current?.();}}
      onError={()=>{setUrl('');setPhase('failed');setNotice('语音地址已失效，可以重新生成。');}}/>
    <div className="reading-voice-actions">
      {busy
        ? <span role="status">正在生成{label}…</span>
        : !url && <button type="button" onClick={()=>generate(false)}>生成{label}</button>}
      {(phase === 'ready' || phase === 'blocked') && <button type="button" onClick={()=>play(false)}>播放{label}</button>}
      {(phase === 'playing' || phase === 'preparing') && <button type="button" onClick={()=>{stopPlayback();if (busy) {pending.current?.abort();pending.current = null;}}}>停止</button>}
      {url && !busy && phase !== 'playing' && <button type="button" className="subtle" onClick={()=>generate(false)}>重新生成</button>}
    </div>
    <p role="status" className="reading-voice-hint">{notice || (phase === 'ready' && !auto ? '语音已生成。' : '')}</p>
    {phase === 'preparing' && <p role="status" className="reading-voice-hint">文字已经可以阅读，语音正在准备。</p>}
    <p className="reading-voice-hint">朗读服务 <ProviderLink source={providerSource(speech, 'tts')}/></p>
  </div>;
}

/**
 * Audio stays local until the reader chooses a submission action.
 */
export default function CloudReadingSpeech({speech, onTranscript, onStart, controlRef}) {
  const [language,setLanguage] = useState('auto');
  const [phase,setPhase] = useState('idle');
  const [notice,setNotice] = useState('');
  const [path,setPath] = useState('');
  const recording = useRef(null);
  const audio = useRef('');
  const pending = useRef(null);
  const available = recorderAvailable();
  const options = recordingOptions(speech);
  const directOptions = speech.directQuestion ? speech.directOnlyLanguages || [] : [];
  const directOnly = directOptions.some(option=>option.id===language);
  const sending = phase === 'sending' || phase === 'understanding';
  useEffect(()=>{
    controlRef.current = reset;
    return ()=>{controlRef.current = null;reset();};
  },[controlRef]);
  useEffect(()=>{
    function hidden() {if (document.hidden) reset();}
    document.addEventListener('visibilitychange',hidden);
    return ()=>document.removeEventListener('visibilitychange',hidden);
  },[]);
  function reset() {
    recording.current?.();
    recording.current = null;
    pending.current?.abort();
    pending.current = null;
    audio.current = '';
    setPhase('idle');
  }
  function start() {
    if (recording.current) return;
    onStart();
    setNotice('');
    setPhase('starting');
    recording.current = recordWav(()=>setPhase('recording'),(encoded,kind)=>{
      recording.current = null;
      audio.current = encoded;
      setPath(kind);
      setPhase('ready');
    },message=>{recording.current = null;setNotice(message);setPhase('idle');},{onPath:setPath});
  }
  async function send(direct) {
    if (pending.current || !audio.current) return;
    const request = new AbortController();
    pending.current = request;
    setPhase(direct ? 'understanding' : 'sending');
    setNotice('');
    const result = await postJSON(direct ? '/api/v1/reading-speech/understand' : '/api/v1/reading-speech/transcribe',
      {audio:audio.current,language},{signal:request.signal,timeout:65000});
    if (request.signal.aborted) return;
    pending.current = null;
    if (result.status === 'ok') {
      audio.current = '';
      setPhase('idle');
      setLanguage('auto');
      if (!direct) setNotice('转写已填入输入框。确认识别文字和回复语音后再提问。');
      onTranscript({...result,direct,selected:language !== 'auto'});
    } else {
      setPhase('ready');
      setNotice(result.message || '没有听清，可以再试一次或直接打字。');
    }
  }
  return <details className="reading-voice-cloud">
    <summary>方言录音</summary>
    {!available
      ? <p className="reading-voice-hint">此浏览器没有可用的录音功能，可以直接打字提问。</p>
      : <>
        <p className="reading-voice-hint">录音最长 12 秒。点发送按钮后，{providerSource(speech, 'asr')?.publisher.split(' · ')[0] || '云端'}才会收到录音。{speech.directQuestion ? '可以把原声交给模型直接理解，不确定时先核对问题。' : '可以在提问前修改转写和语音选项。'}</p>
        <p className="reading-voice-hint">转写服务 <ProviderLink source={providerSource(speech, 'asr')}/></p>
        <div className="reading-voice-actions">
          <select aria-label="录音语种" value={language} disabled={sending || phase==='recording' || phase==='starting'}
            onChange={event=>setLanguage(event.target.value)}>
            {options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
            {directOptions.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          {(phase==='idle' || phase==='starting') && <button type="button" onClick={start} disabled={phase==='starting'}>开始方言录音</button>}
          {phase==='starting' && <span role="status">正在开启麦克风…</span>}
          {phase==='recording' && <button type="button" onClick={()=>recording.current?.(true)}>完成录音</button>}
          {phase==='ready' && speech.directQuestion && <button type="button" onClick={()=>send(true)}>发送录音并提问</button>}
          {phase==='ready' && !directOnly && <button type="button" onClick={()=>send(false)}>发送转写</button>}
          {phase==='sending' && <span role="status">正在转写并判断方言…</span>}
          {phase==='understanding' && <span role="status">正在听录音、理解问题…</span>}
          {phase!=='idle' && <button type="button" className="subtle" onClick={()=>{reset();setNotice('已取消录音。');}}>取消录音</button>}
        </div>
        <p role="status" className="reading-voice-hint">{phase==='recording' ? '正在录音，最多 12 秒，说完点「完成录音」。' : ''}</p>
        <p className="reading-voice-hint">判断方言 <ProviderLink source={providerSource(speech, 'dialectId')}/></p>
      </>}
    {notice && <p role="status" className="reading-voice-hint">{notice}</p>}
  </details>;
}
