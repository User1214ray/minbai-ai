import React, {useEffect, useRef, useState} from 'react';
import {MascotAvatar} from './Mascot.jsx';
import ScreenAnnotation from './ScreenAnnotation.jsx';
import {needsScreenTarget} from './screenAnnotation.js';
import {explainPassage} from './readerApi.js';
import {readingVoiceContext, wakeQuestion} from './readingVoice.js';
import {createRecognizer} from './speech.js';
import {readAloud} from './workspace.js';
import './reading-voice.css';

export default function ReadingVoice({text, selection, visibleParagraph, rate, onAudioStart, screenArticle}) {
  const [open,setOpen] = useState(false);
  const [mic,setMic] = useState('off');
  const [available,setAvailable] = useState(false);
  const [input,setInput] = useState('');
  const [message,setMessage] = useState('');
  const [answer,setAnswer] = useState('');
  const [busy,setBusy] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const [screen,setScreen] = useState(null);
  const [screenAnswer,setScreenAnswer] = useState(false);
  const engine = useRef(null);
  const actions = useRef(null);
  const settings = useRef(null);
  settings.current = {text,selection,visibleParagraph,rate,onAudioStart};

  useEffect(() => {
    let enabled = false, active = false, disposed = false;
    let started = 0, followupUntil = 0, timer, request, speaker, pendingSpeech, lastQuestion;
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
    function play(value) {
      clearTimeout(timer);
      if (active) {
        pendingSpeech = value;
        engine.current.abort();
        return;
      }
      settings.current.onAudioStart?.();
      speaker?.stop();
      const result = readAloud(value,{rate:settings.current.rate,onEnd:note=>{
        speaker = undefined;
        setSpeaking(false);
        if (note) setMessage(note);
        resume();
      }});
      if (result.status === 'ok') {
        speaker = result;
        setSpeaking(true);
      } else {
        speaker = undefined;
        setMessage(result.message);
        resume();
      }
    }
    async function ask(value, aloud, simpler = false) {
      followupUntil = 0;
      const current = settings.current;
      const screenQuestion = wakeQuestion(value) ?? value;
      if (!simpler && needsScreenTarget(screenQuestion)) {
        markScreen(screenQuestion,aloud);
        return;
      }
      const selectedText = window.getSelection()?.toString().trim();
      const payload = simpler ? lastQuestion : readingVoiceContext(value,{
        text:current.text, paragraph:current.visibleParagraph(),
        selection:selectedText === current.selection?.focus ? current.selection : null,
      });
      setOpen(true);
      setAnswer('');
      setScreenAnswer(false);
      if (!payload) {
        setMessage('你想问哪个词或哪句话？可以告诉我词名，或选中原文再问。');
        return;
      }
      lastQuestion = payload;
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
      const result = await explainPassage({...payload,mode:simpler ? 'simpler' : payload.mode},
        {signal:controller.signal});
      if (disposed || controller.signal.aborted) return;
      request = undefined;
      setBusy(false);
      if (result.status !== 'ok') {setMessage(result.message);resume();return;}
      const valueToRead = [result.plain,result.contextual].filter(Boolean).join('\n');
      setAnswer(valueToRead);
      setMessage('');
      if (aloud) play(valueToRead);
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
        void ask(question ?? transcript,true);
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
          play(next);
        } else if (enabled && !request && !speaker && Date.now()-started < 300) {
          stop();
          setOpen(true);
          setMessage('这个浏览器无法持续监听，可以打字提问。');
        } else resume();
      },
    });
    setAvailable(Boolean(engine.current));
    function markScreen(question,aloud) {
      stop();
      setMessage('');
      setOpen(false);
      setScreen({question,aloud});
    }
    actions.current = {
      toggleMic() {
        if (enabled) {stop();setMessage('');return;}
        settings.current.onAudioStart?.();
        setMessage('');
        enabled = true;
        setOpen(false);
        start();
      },
      ask, play, stop, markScreen, simpler() {void ask('',true,true);}, stopSpeech() {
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
    void actions.current?.ask(question,false);
  }

  return <aside className="reading-voice" aria-label="刘看山阅读助手">
    {screen && <ScreenAnnotation article={screenArticle} question={screen.question}
      onClose={()=>{setScreen(null);setOpen(true);}}
      onAnswer={result=>{
        const reply=[result.plain,result.contextual,result.uncertainty].filter(Boolean).join('\n');
        setScreenAnswer(true);
        setAnswer(reply);
        setMessage('');
        setOpen(true);
        setScreen(null);
        if (screen.aloud) actions.current?.play(reply);
      }}/>}
    {open && <section id="reading-voice-panel" className="reading-voice-panel" aria-label="明白 AI 语音问答">
      <header><MascotAvatar/><strong>明白 AI</strong>
        <button type="button" onClick={()=>{actions.current?.stop();setOpen(false);setMessage('');}}>收起助手</button>
      </header>
      {available && <button type="button" aria-pressed={mic !== 'off'}
        onClick={()=>actions.current?.toggleMic()}>{mic === 'off' ? '开启语音唤醒' : '关闭麦克风'}</button>}
      <p className="reading-voice-hint">{!available ? '此浏览器可用文字提问。' : mic === 'off'
        ? '开启后，浏览器会监听唤醒词。离开页面时自动停止。'
        : mic === 'starting' ? '正在开启麦克风…' : '说「明白 AI，给我解释一下……」'}</p>
      <button type="button" onClick={()=>actions.current?.markScreen('请解释我圈出的内容。',false)}>标注当前屏幕</button>
      {(message || answer) && <div className="reading-voice-bubble" role="status">
        {message && <p>{message}</p>}{answer && <p>{answer}</p>}
      </div>}
      {answer && <div className="reading-voice-actions">
        <button type="button" onClick={()=>speaking
          ? actions.current?.stopSpeech() : actions.current?.play(answer)}>{speaking ? '停止朗读' : '朗读回答'}</button>
        {!screenAnswer && <button type="button" onClick={()=>actions.current?.simpler()}>再简单一点</button>}
      </div>}
      <form onSubmit={submit}>
        <input aria-label="向明白 AI 提问" placeholder="也可以打字提问" maxLength={300}
          value={input} onChange={event=>setInput(event.target.value)}/>
        <button disabled={busy || !input.trim()}>提问</button>
      </form>
    </section>}
    <button type="button" className="reading-voice-launch" aria-expanded={open} aria-controls={open ? 'reading-voice-panel' : undefined}
      onClick={()=>{if (open) actions.current?.stop();setOpen(!open);}}>
      <MascotAvatar/>{open ? '收起' : mic === 'listening' ? '等待唤醒' : mic === 'starting' ? '开启中…' : '问明白 AI'}
    </button>
  </aside>;
}
