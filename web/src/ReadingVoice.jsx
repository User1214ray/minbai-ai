import React, {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {MascotAvatar} from './Mascot.jsx';
import ScreenAnnotation from './ScreenAnnotation.jsx';
import {needsScreenTarget} from './screenAnnotation.js';
import {explainPassage} from './readerApi.js';
import {paragraphReadingContext,readingVoiceContext,recentVoiceHistory,wakeQuestion} from './readingVoice.js';
import {createRecognizer} from './speech.js';
import {readAloud,sourceParagraphs} from './workspace.js';
import './reading-voice.css';

export default function ReadingVoice({text,selection,visibleParagraph,rate,onAudioStart,screenArticle,paragraphRequest}) {
  const [open,setOpen] = useState(false);
  const [mic,setMic] = useState('off');
  const [available,setAvailable] = useState(false);
  const [input,setInput] = useState('');
  const [message,setMessage] = useState('');
  const [turns,setTurns] = useState([]);
  const [review,setReview] = useState(false);
  const [audioNote,setAudioNote] = useState('');
  const [busy,setBusy] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const [screen,setScreen] = useState(null);
  const engine = useRef(null);
  const actions = useRef(null);
  const settings = useRef(null);
  const panel = useRef(null);
  const launcher = useRef(null);
  const inputRef = useRef(null);
  const log = useRef(null);
  const follow = useRef(true);
  const paragraphs = useMemo(()=>sourceParagraphs(text),[text]);
  useLayoutEffect(()=>{
    if (open && log.current && follow.current) log.current.scrollTop=log.current.scrollHeight;
  },[open,turns]);
  useLayoutEffect(()=>{
    if (open) (review ? inputRef.current : panel.current)?.focus({preventScroll:true});
  },[open,review]);
  useEffect(()=>{
    if (!paragraphRequest) return;
    void actions.current?.ask('解释本段',false,false,paragraphRequest.number);
    const frame = requestAnimationFrame(()=>panel.current?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[paragraphRequest]);
  settings.current = {text,selection,visibleParagraph,rate,onAudioStart};

  useEffect(() => {
    let enabled = false, active = false, disposed = false, reviewing = false;
    let started = 0, followupUntil = 0, timer, request, speaker, pendingSpeech, lastQuestion;
    let conversation = [];
    function stop() {
      enabled = false;
      reviewing = false;
      followupUntil = 0;
      clearTimeout(timer);
      request?.abort();
      request = pendingSpeech = undefined;
      if (active) engine.current?.abort();
      speaker?.stop();
      speaker = undefined;
      if (!disposed) {setMic('off');setBusy(false);setSpeaking(false);setReview(false);}
    }
    function resume() {
      clearTimeout(timer);
      if (!enabled || disposed || active || request || speaker || pendingSpeech || reviewing || document.hidden) return;
      timer = setTimeout(start,350);
    }
    function start() {
      if (disposed || active || !engine.current || document.hidden) return;
      active = true;
      started = Date.now();
      setMic('starting');
      engine.current.start();
    }
    function play(value,quiet = false) {
      clearTimeout(timer);
      if (active) {
        pendingSpeech = {value,quiet};
        engine.current.abort();
        return;
      }
      settings.current.onAudioStart?.();
      setAudioNote('');
      speaker?.stop();
      const result = readAloud(value,{rate:settings.current.rate,onEnd:note=>{
        speaker = undefined;
        setSpeaking(false);
        if (note && !quiet) setAudioNote(note);
        resume();
      }});
      if (result.status === 'ok') {
        speaker = result;
        setSpeaking(true);
      } else {
        speaker = undefined;
        if (!quiet) setAudioNote('这台设备暂时不能朗读中文。回答仍可在上方阅读。');
        resume();
      }
    }
    async function ask(value,aloud,simpler = false,paragraph) {
      followupUntil = 0;
      reviewing = false;
      setReview(false);
      const current = settings.current;
      const screenQuestion = wakeQuestion(value) ?? value;
      if (!paragraph && !simpler && needsScreenTarget(screenQuestion)) {
        markScreen(screenQuestion,aloud);
        return;
      }
      const selectedText = window.getSelection()?.toString().trim();
      const payload = paragraph ? paragraphReadingContext(current.text,paragraph) : simpler ? lastQuestion : readingVoiceContext(screenQuestion,{
        text:current.text, paragraph:current.visibleParagraph(),
        selection:selectedText === current.selection?.focus ? current.selection : null,
        previous:lastQuestion,
      });
      setOpen(true);
      setAudioNote('');
      if (!payload) {
        setMessage('你想问哪个词或哪句话？可以告诉我词名，或选中原文再问。');
        resume();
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
      const result = await explainPassage({...payload,mode:simpler ? 'simpler' : payload.mode,
        question:simpler ? '把上一条再解释简单一点。' : payload.question,
        history:recentVoiceHistory(conversation)},
        {signal:controller.signal});
      if (disposed || controller.signal.aborted) return;
      request = undefined;
      setBusy(false);
      if (result.status !== 'ok') {
        setMessage(result.message);
        if (value && !paragraph) setInput(value);
        resume();
        return;
      }
      const valueToRead = [result.plain,result.contextual].filter(Boolean).join('\n');
      lastQuestion = payload;
      append({kind:'text',question:simpler ? '再简单一点' : paragraph ? '解释第 '+paragraph+' 段' : screenQuestion,
        plain:result.plain,detail:result.contextual,example:result.example,source:payload.focus,answer:valueToRead});
      setMessage('');
      if (aloud) play(valueToRead,true);
      else resume();
    }
    function append(turn) {
      follow.current = true;
      conversation = [...conversation,turn];
      setTurns(conversation);
    }
    engine.current = createRecognizer({
      continuous:true,
      onStart:()=>{if (enabled) setMic('listening');},
      onFinal:transcript=>{
        if (!enabled || request || speaker || pendingSpeech || reviewing) return;
        const question = wakeQuestion(transcript);
        if (question === null && Date.now() >= followupUntil) return;
        if (question === '') {
          followupUntil = Date.now() + 8000;
          setOpen(true);
          setMessage('我在。你想问哪一段？');
          return;
        }
        const value = question ?? transcript;
        if (needsScreenTarget(value)) {markScreen(value,true);return;}
        reviewing = true;
        followupUntil = 0;
        setInput(Array.from(value).slice(0,300).join(''));
        setReview(true);
        setOpen(true);
        setMic('review');
        setMessage('请确认识别文字，可以先修改再提问。');
        if (active) engine.current.abort();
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
          play(next.value,next.quiet);
        } else if (enabled && !reviewing && !request && !speaker && Date.now()-started < 300) {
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
      setScreen({question,aloud,paragraph:settings.current.visibleParagraph()});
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
      ask, play, stop, markScreen,
      submit(value) {void ask(value,reviewing);},
      discard() {reviewing=false;setReview(false);setInput('');setMessage('');resume();},
      simpler() {void ask('',false,true);},
      acceptScreen(result,screen) {
        lastQuestion = undefined;
        const reply=[result.plain,result.contextual,result.uncertainty].filter(Boolean).join('\n');
        append({kind:'screen',question:screen.question,plain:result.plain,
          detail:[result.contextual,result.uncertainty].filter(Boolean).join('\n'),
          source:result.transcript,answer:reply});
        if (screen.aloud) play(reply,true);
      },
      stopSpeech() {
        speaker?.stop();
        speaker = pendingSpeech = undefined;
        setSpeaking(false);
        resume();
      },
    };
    function hidden() {if (document.hidden) stop();}
    function pageHide() {stop();}
    function stopAll() {stop();setScreen(null);}
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('pagehide',pageHide);
    window.addEventListener('reading-audio-start',pageHide);
    window.addEventListener('reading-all-stop',stopAll);
    return () => {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('pagehide',pageHide);
      window.removeEventListener('reading-audio-start',pageHide);
      window.removeEventListener('reading-all-stop',stopAll);
    };
  }, []);

  function submit(event) {
    event.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    setInput('');
    actions.current?.submit(question);
  }
  function dismiss() {
    actions.current?.stop();
    setOpen(false);
    setMessage('');
    launcher.current?.focus({preventScroll:true});
  }
  const latest = turns.at(-1);

  return <aside className="reading-voice" aria-label="刘看山阅读助手">
    {screen && <ScreenAnnotation article={screenArticle} question={screen.question}
      paragraphs={paragraphs} initialParagraph={screen.paragraph}
      onParagraph={number=>{
        setScreen(null);
        void actions.current?.ask('解释所选段落',screen.aloud,false,number);
      }}
      onClose={()=>{setScreen(null);setOpen(true);}}
      onAnswer={result=>{
        actions.current?.acceptScreen(result,screen);
        setMessage('');
        setOpen(true);
        setScreen(null);
      }}/>}
    {open && <section ref={panel} tabIndex={-1} id="reading-voice-panel" className="reading-voice-panel" aria-label="明白 AI 语音问答">
      <header><MascotAvatar/><strong>明白 AI</strong>
        <button type="button" onClick={dismiss}>收起助手</button>
      </header>
      {available && <button type="button" aria-pressed={mic !== 'off'}
        onClick={()=>actions.current?.toggleMic()}>{mic === 'off' ? '开启语音唤醒' : '关闭麦克风'}</button>}
      <p className="reading-voice-hint">{!available ? '此浏览器可用文字提问。' : mic === 'off'
        ? '开启后，浏览器会监听唤醒词。离开页面时自动停止。'
        : mic === 'starting' ? '正在开启麦克风…' : mic === 'review' ? '麦克风已暂停，正在等你确认。' :
          '说「明白 AI，给我解释一下……」'}</p>
      <button type="button" onClick={()=>actions.current?.markScreen('请解释我圈出的内容。',false)}>标注当前屏幕</button>
      {latest && <div className="reading-voice-log" role="log" aria-label="本篇问答记录" tabIndex={0} ref={log}
        onScroll={event=>{const el=event.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<28;}}>
        {turns.map((turn,index)=><div key={index} className="reading-voice-turn">
          <p className="reading-voice-question">{turn.question}</p>
          <div className="reading-voice-bubble">
            <p>{turn.plain}</p>
            {turn.detail && <details><summary>多了解一点</summary><p>{turn.detail}</p></details>}
            {turn.example && <details><summary>看例子</summary><p>{turn.example}</p></details>}
            {turn.source && <details><summary>{turn.kind==='screen' ? '看识别的图中文字' : '看原文'}</summary><p>{turn.source}</p></details>}
          </div>
        </div>)}
      </div>}
      {message && <p role="status" className="reading-voice-hint">{message}</p>}
      {latest && <div className="reading-voice-actions">
        <button type="button" onClick={()=>speaking
          ? actions.current?.stopSpeech() : actions.current?.play(latest.answer)}>{speaking ? '停止朗读' : '朗读回答'}</button>
        {latest.kind==='text' && <button type="button" disabled={busy} onClick={()=>actions.current?.simpler()}>再简单一点</button>}
      </div>}
      {audioNote && <p role="status" className="reading-voice-hint">{audioNote}</p>}
      <form onSubmit={submit}>
        <input ref={inputRef} aria-label="向明白 AI 提问" placeholder="在这里打字提问" maxLength={300}
          value={input} onChange={event=>setInput(event.target.value)}/>
        <button disabled={busy || !input.trim()}>{review ? '确认提问' : '提问'}</button>
      </form>
      {review && <button type="button" className="subtle" onClick={()=>actions.current?.discard()}>丢弃识别文字</button>}
    </section>}
    <button ref={launcher} type="button" className="reading-voice-launch" aria-expanded={open} aria-controls={open ? 'reading-voice-panel' : undefined}
      onClick={()=>{if (open) dismiss();else setOpen(true);}}>
      <MascotAvatar/>{open ? '收起' : mic === 'listening' ? '等待唤醒' : mic === 'starting' ? '开启中…' : '问明白 AI'}
    </button>
  </aside>;
}
