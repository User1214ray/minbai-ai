import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {MascotAvatar} from './Mascot.jsx';
import CloudReadingSpeech, {CloudNarration} from './CloudReadingSpeech.jsx';
import {loadCapabilities} from './capabilities.js';
import {explainPassage} from './readerApi.js';
import {readingVoiceContext, recentVoiceHistory, wakeQuestion} from './readingVoice.js';
import {createRecognizer} from './speech.js';
import {readAloud} from './workspace.js';
import {replyDialects,speechSources} from './readingVoiceSources.js';
import './reading-voice.css';

export default function ReadingVoice({text, selection, visibleParagraph, rate, onAudioStart}) {
  const [open,setOpen] = useState(false);
  const [mic,setMic] = useState('off');
  const [available,setAvailable] = useState(false);
  const [cloud,setCloud] = useState(false);
  const [input,setInput] = useState('');
  const [transcribed,setTranscribed] = useState(null);
  const [replyDialect,setReplyDialect] = useState('unknown');
  const [autoNarration,setAutoNarration] = useState(false);
  const [message,setMessage] = useState('');
  const [turns,setTurns] = useState([]);
  const [audioNote,setAudioNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const engine = useRef(null);
  const actions = useRef(null);
  const settings = useRef(null);
  const log = useRef(null);
  const followLog = useRef(true);
  useLayoutEffect(()=>{
    if (open && log.current && followLog.current) log.current.scrollTop = log.current.scrollHeight;
  },[open,turns,busy,message,audioNote]);
  useEffect(()=>{
    if (!open) return;
    let visible = true;
    loadCapabilities().then(result=>{if (visible) setCloud(result?.cloudSpeech === true);});
    return ()=>{visible=false;};
  },[open]);
  settings.current = {text,selection,visibleParagraph,rate,onAudioStart};

  useEffect(() => {
    let enabled = false, active = false, disposed = false;
    let started = 0, followupUntil = 0, timer, request, speaker, pendingSpeech, lastQuestion, lastVoice;
    let conversation = [];
    function stop() {
      enabled = false;
      followupUntil = 0;
      clearTimeout(timer);
      request?.abort();
      request = pendingSpeech = undefined;
      if (active) engine.current?.abort();
      speaker?.stop();
      speaker = undefined;
      if (!disposed) {setMic('off');setBusy(false);setSpeaking(false);}
    }
    function resume() {
      clearTimeout(timer);
      if (!enabled || disposed || active || request || speaker || pendingSpeech || document.hidden) return;
      timer = setTimeout(start,350);
    }
    function start() {
      if (disposed || active || !engine.current || document.hidden) return;
      active = true;
      started = Date.now();
      setMic('starting');
      engine.current.start();
    }
    function play(value, automatic = false) {
      clearTimeout(timer);
      if (active) {
        pendingSpeech = {value,automatic};
        engine.current.abort();
        return;
      }
      settings.current.onAudioStart?.();
      setAudioNote('');
      speaker?.stop();
      const result = readAloud(value,{rate:settings.current.rate,onEnd:note=>{
        speaker = undefined;
        setSpeaking(false);
        if (note) setAudioNote(note);
        resume();
      }});
      if (result.status === 'ok') {
        speaker = result;
        setSpeaking(true);
      } else {
        speaker = undefined;
        if (!automatic) setAudioNote('设备语音暂不可用，仍可阅读气泡。');
        resume();
      }
    }
    async function ask(value, {aloud=false,simpler=false,inputSource,voiceDialect,dialectSource} = {}) {
      followupUntil = 0;
      const current = settings.current;
      const selectedText = window.getSelection()?.toString().trim();
      const payload = simpler ? lastQuestion : readingVoiceContext(value,{
        text:current.text, paragraph:current.visibleParagraph(),
        selection:selectedText === current.selection?.focus ? current.selection : null,
        previous:lastQuestion,
      });
      followLog.current = true;
      setOpen(true);
      setAudioNote('');
      if (!payload) {
        setMessage('你想问哪个词或哪句话？可以告诉我词名，或选中原文再问。');
        return;
      }
      request?.abort();
      const controller = new AbortController();
      request = controller;
      pendingSpeech = undefined;
      clearTimeout(timer);
      if (active) engine.current.abort();
      speaker?.stop();
      speaker = undefined;
      setSpeaking(false);
      setBusy(true);
      setMessage('我看看这段是怎么讲的。');
      const result = await explainPassage({...payload,question:simpler ? '请把上一条回答再解释简单一点' : payload.question,
        mode:simpler ? 'simpler' : payload.mode,history:recentVoiceHistory(conversation),
        voiceDialect:simpler ? lastVoice : voiceDialect},
        {signal:controller.signal});
      if (disposed || controller.signal.aborted) return;
      request = undefined;
      setBusy(false);
      if (result.status !== 'ok') {setMessage(result.message);resume();return;}
      const valueToRead = [result.plain,result.contextual].filter(Boolean).join('\n');
      lastQuestion = payload;
      lastVoice = result.voiceDialect;
      const dialect = result.voiceDialect || 'mandarin';
      const useCloud = Boolean((aloud || inputSource) && result.voiceDialect &&
        (dialect === 'mandarin' ? inputSource : result.spoken));
      conversation = [...conversation,{question:simpler ? '再简单一点' : value,answer:valueToRead,
        sources:result.dialectSources || [],inputSource,dialectSource,dialect,spoken:result.spoken}];
      setAutoNarration(useCloud);
      setTurns(conversation);
      setMessage('');
      if (aloud && dialect === 'mandarin' && !useCloud) play(valueToRead,true);
      else resume();
    }
    engine.current = createRecognizer({
      continuous:true,
      onStart:()=>{if (enabled) setMic('listening');},
      onFinal:transcript=>{
        if (!enabled || request || speaker || pendingSpeech) return;
        const question = wakeQuestion(transcript);
        if (question === null && Date.now() >= followupUntil) return;
        if (question === '') {
          followupUntil = Date.now() + 8000;
          setOpen(true);
          setMessage('我在。你想问哪一段？');
          return;
        }
        void ask(question ?? transcript,{aloud:true,voiceDialect:'auto'});
      },
      onError:(message,code)=>{
        if (!enabled || code === 'no-speech') return;
        stop();
        if (!code) active = false;
        setOpen(true);
        setMessage(message);
      },
      onEnd:()=>{
        active = false;
        if (disposed) return;
        if (pendingSpeech) {
          const next = pendingSpeech;
          pendingSpeech = undefined;
          play(next.value,next.automatic);
        } else if (enabled && !request && !speaker && Date.now()-started < 300) {
          stop();
          setOpen(true);
          setMessage('这个浏览器无法持续监听，可以打字提问。');
        } else resume();
      },
    });
    setAvailable(Boolean(engine.current));
    actions.current = {
      toggleMic() {
        if (enabled) {stop();setMessage('');return;}
        settings.current.onAudioStart?.();
        setMessage('');
        enabled = true;
        setOpen(false);
        start();
      },
      ask, play, stop, simpler() {void ask('',{aloud:true,simpler:true});}, stopSpeech() {
        speaker?.stop();
        speaker = pendingSpeech = undefined;
        setSpeaking(false);
        resume();
      },
    };
    function hidden() {if (document.hidden) stop();}
    function pageHide() {stop();}
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('pagehide',pageHide);
    window.addEventListener('reading-audio-start',pageHide);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('pagehide',pageHide);
      window.removeEventListener('reading-audio-start',pageHide);
    };
  }, []);

  function submit(event) {
    event.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    setInput('');
    setTranscribed(null);
    void actions.current?.ask(question,transcribed ? {
      inputSource:speechSources.asr,
      voiceDialect:replyDialect === 'unknown' ? 'auto' : replyDialect,
      dialectSource:transcribed.dialectMethod === 'audio' && replyDialect === transcribed.dialect
        ? speechSources.audio : undefined,
    } : undefined);
  }
  const latest = turns.at(-1);
  const dialectReply = latest && latest.dialect !== 'mandarin';

  return <aside className="reading-voice" aria-label="刘看山阅读助手">
    {open && <section id="reading-voice-panel" className="reading-voice-panel" aria-label="明白 AI 语音问答">
      <header><MascotAvatar/><strong>明白 AI</strong>
        <button type="button" onClick={()=>{actions.current?.stop();setOpen(false);setMessage('');}}>收起助手</button>
      </header>
      {available && <button type="button" aria-pressed={mic !== 'off'}
        onClick={()=>actions.current?.toggleMic()}>{mic === 'off' ? '开启语音唤醒' : '关闭麦克风'}</button>}
      <p className="reading-voice-hint">{!available ? '此浏览器可用文字提问。' : mic === 'off'
        ? '开启后，浏览器会监听唤醒词。离开页面时自动停止。'
        : mic === 'starting' ? '正在开启麦克风…' : '说「明白 AI，给我解释一下……」'}</p>
      {(turns.length > 0 || message) && <div className="reading-voice-log" ref={log}
        role="log" aria-label="本篇问答记录" tabIndex={0}
        onScroll={event=>{const el=event.currentTarget;
          followLog.current=el.scrollHeight-el.scrollTop-el.clientHeight<28;}}>
        {turns.map((turn,index)=><div className="reading-voice-turn" key={index}>
          <p className="reading-voice-question">{turn.question}</p>
          <div className="reading-voice-bubble">
            <p>{turn.answer}</p>
            {(turn.sources.length > 0 || turn.inputSource) && <details className="reading-voice-sources">
              <summary>查看来源</summary>
              <p>答复由 AI 结合文章生成。</p>
              {turn.spoken && <p>语音方言 {replyDialects[turn.dialect]}，文字为普通话。</p>}
              {turn.inputSource && <p>语音转写 <a href={turn.inputSource.url} target="_blank" rel="noreferrer">{turn.inputSource.publisher}</a></p>}
              {turn.dialectSource && <p>方言判断 <a href={turn.dialectSource.url} target="_blank" rel="noreferrer">{turn.dialectSource.publisher}</a></p>}
              {turn.sources.map(source=><p key={source.url}>
                方言参考 <a href={source.url} target="_blank" rel="noreferrer">{source.variety}「{source.term}」 · {source.publisher}</a>
              </p>)}
            </details>}
          </div>
        </div>)}
        {message && <p className="reading-voice-hint" role="status">{message}</p>}
      </div>}
      {turns.length > 0 && <div className="reading-voice-actions">
        {!dialectReply && <button type="button" onClick={()=>speaking
          ? actions.current?.stopSpeech() : actions.current?.play(turns.at(-1).answer)}>{speaking ? '停止朗读' : '朗读回答'}</button>
        }
        <button type="button" onClick={()=>actions.current?.simpler()}>再简单一点</button>
      </div>}
      {audioNote && <p className="reading-voice-hint" role="status">{audioNote}</p>}
      {dialectReply && !latest.spoken && <p className="reading-voice-hint">暂未生成{replyDialects[latest.dialect]}语音，可先阅读文字。</p>}
      {dialectReply && latest.spoken && !cloud && <p className="reading-voice-hint">当前语音服务不可用，可先阅读文字。</p>}
      {cloud && !busy && latest && (!dialectReply || latest.spoken) &&
        <CloudNarration key={turns.length} dialect={latest.dialect} answer={latest.spoken || latest.answer} auto={autoNarration}
          onStart={()=>{setAutoNarration(false);actions.current?.stop();onAudioStart?.();}}/>}
      {cloud && !busy && <CloudReadingSpeech onTranscript={result=>{
        setInput(wakeQuestion(result.transcript) ?? result.transcript);
        setTranscribed(result);
        setReplyDialect(replyDialects[result.dialect] ? result.dialect : 'unknown');
      }}
        onStart={()=>{actions.current?.stop();onAudioStart?.();}}/>}
      {transcribed && <div className="reading-voice-cloud">
        <label>回复语音 <select value={replyDialect} onChange={event=>setReplyDialect(event.target.value)}>
          <option value="unknown">未能确定，可手动选择</option>
          {Object.entries(replyDialects).map(([code,label])=><option key={code} value={code}>{label}</option>)}
        </select></label>
        {transcribed.dialectMethod === 'audio' && <p className="reading-voice-hint">
          方言判断 <a href={speechSources.audio.url} target="_blank" rel="noreferrer">{speechSources.audio.publisher}</a>
        </p>}
        {transcribed.dialectMethod === 'lexicon' && <p className="reading-voice-hint">根据用词推测，可手动纠正。</p>}
      </div>}
      <form onSubmit={submit}>
        <input aria-label="向明白 AI 提问" placeholder="也可以打字提问" maxLength={300}
          value={input} onChange={event=>{setInput(event.target.value);if (!event.target.value.trim()) setTranscribed(null);}}/>
        <button disabled={busy || !input.trim()}>提问</button>
      </form>
    </section>}
    <button type="button" className="reading-voice-launch" aria-expanded={open} aria-controls={open ? 'reading-voice-panel' : undefined}
      onClick={()=>{if (open) actions.current?.stop();setOpen(!open);}}>
      <MascotAvatar/>{open ? '收起' : mic === 'listening' ? '等待唤醒' : mic === 'starting' ? '开启中…' : '问明白 AI'}
    </button>
  </aside>;
}
