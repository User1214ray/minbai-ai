import React, {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {MascotAvatar} from './Mascot.jsx';
import ScreenAnnotation from './ScreenAnnotation.jsx';
import {needsScreenTarget} from './screenAnnotation.js';
import {loadCapabilities} from './capabilities.js';
import {explainPassage} from './readerApi.js';
import {paragraphReadingContext,readingVoiceContext,recentVoiceHistory,wakeQuestion} from './readingVoice.js';
import {createRecognizer} from './speech.js';
import CloudReadingSpeech, {CloudNarration} from './CloudReadingSpeech.jsx';
import {UNKNOWN, dialectName, methodNote, providerSource, replyVoiceOptions} from './speechConfig.js';
import {readAloud,sourceParagraphs} from './workspace.js';
import './reading-voice.css';

export default function ReadingVoice({text,selection,visibleParagraph,rate,onAudioStart,screenArticle,paragraphRequest}) {
  const [open,setOpen] = useState(false);
  const [mic,setMic] = useState('off');
  const [available,setAvailable] = useState(false);
  const [speech,setSpeech] = useState(null);
  const [input,setInput] = useState('');
  const [transcribed,setTranscribed] = useState(null);
  const [replyDialect,setReplyDialect] = useState(UNKNOWN);
  const [narration,setNarration] = useState(null);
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
  const cloudStop = useRef(null);
  const recorderReset = useRef(null);
  const cloud = speech?.available === true ? speech : null;
  const speechRef = useRef(speech);
  speechRef.current = speech;
  const voiceOptions = replyVoiceOptions(speech);
  const paragraphs = useMemo(()=>sourceParagraphs(text),[text]);
  useLayoutEffect(()=>{
    if (open && log.current && follow.current) log.current.scrollTop=log.current.scrollHeight;
  },[open,turns]);
  useLayoutEffect(()=>{
    if (open) (review ? inputRef.current : panel.current)?.focus({preventScroll:true});
  },[open,review]);
  useEffect(()=>{
    let alive = true;
    loadCapabilities().then(result=>{if (alive) setSpeech(result?.speech || null);});
    return ()=>{alive = false;};
  },[]);
  useEffect(()=>{
    if (!paragraphRequest) return;
    void actions.current?.ask('解释本段',false,false,paragraphRequest.number);
    const frame = requestAnimationFrame(()=>panel.current?.focus({preventScroll:true}));
    return ()=>cancelAnimationFrame(frame);
  },[paragraphRequest]);
  settings.current = {text,selection,visibleParagraph,rate,onAudioStart};

  useEffect(() => {
    let enabled = false, active = false, disposed = false, reviewing = false;
    let started = 0, followupUntil = 0, timer, request, speaker, pendingSpeech, lastQuestion, lastVoice;
    let conversation = [];
    function releaseCloud() {cloudStop.current?.release();}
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
      recorderReset.current?.();
      releaseCloud();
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
      releaseCloud();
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
    async function ask(value,aloud,simpler = false,paragraph,extra = {}) {
      followupUntil = 0;
      reviewing = false;
      setReview(false);
      const current = settings.current;
      const article = current.text;
      const screenQuestion = wakeQuestion(value) ?? value;
      if (!paragraph && !simpler && needsScreenTarget(screenQuestion)) {
        markScreen(screenQuestion,aloud && !extra.textOnly);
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
      recorderReset.current?.();
      releaseCloud();
      setNarration(null);
      setSpeaking(false);
      setBusy(true);
      setMessage('我看看这段是怎么讲的。');
      const voiceDialect = simpler ? lastVoice : extra.voiceDialect;
      const result = await explainPassage({...payload,mode:simpler ? 'simpler' : payload.mode,
        question:simpler ? '把上一条再解释简单一点。' : payload.question,
        history:recentVoiceHistory(conversation),voiceDialect},
        {signal:controller.signal});
      if (disposed || controller.signal.aborted || request !== controller) return;
      request = undefined;
      if (settings.current.text !== article) return;
      setBusy(false);
      if (result.status !== 'ok') {
        setMessage(result.message);
        if (value && !paragraph) setInput(value);
        resume();
        return;
      }
      const valueToRead = [result.plain,result.contextual].filter(Boolean).join('\n');
      lastQuestion = payload;
      lastVoice = result.voiceDialect;
      const dialect = result.voiceDialect || 'mandarin';
      append({kind:'text',question:simpler ? '再简单一点' : paragraph ? '解释第 '+paragraph+' 段' : screenQuestion,
        plain:result.plain,detail:result.contextual,example:result.example,source:payload.focus,answer:valueToRead,
        dialect,spoken:result.spoken,spokenCheck:result.spokenCheck,sources:result.dialectSources || [],
        inputSource:extra.inputSource,dialectSource:extra.dialectSource,inputMethod:extra.inputMethod});
      setMessage('');
      const wantsAudio = !extra.textOnly && Boolean(aloud || extra.inputSource);
      if (result.spoken) {
        setNarration({dialect,text:result.spoken,auto:wantsAudio,serial:conversation.length});
        resume();
      } else if (dialect !== 'mandarin') {
        if (wantsAudio) setAudioNote('没有生成可靠的'+dialectName(speechRef.current,dialect)+'口语稿，回答仍可在上方阅读，或选择普通话朗读。');
        resume();
      } else if (aloud && wantsAudio) play(valueToRead,true);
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
        setTranscribed(null);
        setReplyDialect(UNKNOWN);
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
      setNarration(null);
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
      reviewTranscript() {reviewing=true;setReview(true);},
      submit(value,extra) {void ask(value,reviewing,false,undefined,extra);},
      discard() {reviewing=false;setReview(false);setInput('');setTranscribed(null);setReplyDialect(UNKNOWN);setMessage('');resume();},
      simpler() {void ask('',false,true);},
      acceptScreen(result,screen) {
        lastQuestion = undefined;
        const reply=[result.plain,result.contextual,result.uncertainty].filter(Boolean).join('\n');
        append({kind:'screen',question:screen.question,plain:result.plain,
          detail:[result.contextual,result.uncertainty].filter(Boolean).join('\n'),
          source:result.transcript,answer:reply,dialect:'mandarin',sources:[]});
        if (screen.aloud) play(reply,true);
      },
      stopSpeech() {
        speaker?.stop();
        speaker = pendingSpeech = undefined;
        cloudStop.current?.pause();
        setSpeaking(false);
        resume();
      },
      resetConversation() {
        stop();
        conversation = [];
        lastQuestion = lastVoice = undefined;
        setTurns([]);setMessage('');setInput('');setTranscribed(null);
        setReplyDialect(UNKNOWN);setNarration(null);setAudioNote('');
      },
      narrate(next) {releaseCloud();setNarration(next);},
      cloudStarting() {
        // 播报开始时先释放麦克风与本地朗读，但不要停掉正在播放的云端音频。
        enabled = false;
        clearTimeout(timer);
        if (active) engine.current.abort();
        recorderReset.current?.();
        speaker?.stop();
        speaker = pendingSpeech = undefined;
        setSpeaking(false);
        setMic('off');
        settings.current.onAudioStart?.();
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
  // 换文章：停掉一切进行中的语音、播放与请求，清空本篇问答。
  const firstText = useRef(text);
  useEffect(()=>{
    if (firstText.current === text) return;
    firstText.current = text;
    actions.current?.resetConversation();
  },[text]);

  function audioSource(result) {
    return providerSource(speech,result.direct ? 'dialectId' : 'asr');
  }
  function receiveRecording(result) {
    const question = wakeQuestion(result.transcript) ?? result.transcript;
    const voiceDialect = voiceOptions.some(option=>option.value===result.dialect) ? result.dialect : UNKNOWN;
    if (result.direct && result.requiresReview === false && question) {
      setInput('');
      setTranscribed(null);
      setReplyDialect(UNKNOWN);
      void actions.current?.ask(question,true,false,undefined,{
        voiceDialect,inputSource:audioSource(result),inputMethod:'audio',
      });
      return;
    }
    actions.current?.reviewTranscript();
    setInput(question);
    setTranscribed(result);
    setReplyDialect(voiceDialect);
  }
  function submit(event) {
    event.preventDefault();
    const question = input.trim();
    if (!question || busy) return;
    const extra = review && transcribed ? {
      inputSource:audioSource(transcribed),
      inputMethod:transcribed.dialectMethod,
      textOnly:transcribed.textOnly && replyDialect === UNKNOWN,
      dialectSource:!transcribed.direct && transcribed.dialectMethod === 'audio' && replyDialect === transcribed.dialect
        ? providerSource(speech,'dialectId') : undefined,
    } : {};
    const voiceDialect = review && replyDialect !== UNKNOWN ? replyDialect : undefined;
    setInput('');
    setTranscribed(null);
    setReplyDialect(UNKNOWN);
    actions.current?.submit(question,{...extra,voiceDialect});
  }
  function dismiss() {
    actions.current?.stop();
    setOpen(false);
    setMessage('');
    launcher.current?.focus({preventScroll:true});
  }
  const latest = turns.at(-1);
  const dialectReply = latest && latest.dialect !== 'mandarin';
  const speakInMandarin = () => actions.current?.narrate({dialect:'mandarin',text:latest.answer,auto:false,serial:turns.length});
  const narrationVisible = cloud && !busy && narration;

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
            {turn.sources.length > 0 || turn.inputSource || turn.spoken ? <details className="reading-voice-sources">
              <summary>查看来源</summary>
              <p>答复由 AI 结合文章生成。</p>
              {turn.spoken && turn.dialect !== 'mandarin' && <p>语音方言 {dialectName(speech,turn.dialect)}，文字为普通话。</p>}
              {turn.inputSource && <p>录音识别 <a href={turn.inputSource.url} target="_blank" rel="noreferrer">{turn.inputSource.publisher}</a></p>}
              {turn.dialectSource && <p>方言判断 <a href={turn.dialectSource.url} target="_blank" rel="noreferrer">{turn.dialectSource.publisher}</a></p>}
              {turn.inputMethod === 'lexicon' && <p>方言按用词推测，可手动纠正。</p>}
              {turn.sources.map(source=><p key={source.url}>
                方言参考 <a href={source.url} target="_blank" rel="noreferrer">{source.variety}「{source.term}」 · {source.publisher}</a>
              </p>)}
            </details> : null}
          </div>
        </div>)}
      </div>}
      {message && <p role="status" className="reading-voice-hint">{message}</p>}
      {latest && !narrationVisible && <div className="reading-voice-actions">
        <button type="button" onClick={()=>speaking
          ? actions.current?.stopSpeech() : actions.current?.play(latest.answer)}>{speaking ? '停止朗读' : '朗读回答'}</button>
        {latest.kind==='text' && <button type="button" disabled={busy} onClick={()=>actions.current?.simpler()}>再简单一点</button>}
        {cloud && (dialectReply || audioNote) && <button type="button" onClick={speakInMandarin}>用普通话朗读回答</button>}
        {cloud && !dialectReply && !audioNote && <button type="button" onClick={speakInMandarin}>云端中文朗读</button>}
      </div>}
      {narrationVisible && <div className="reading-voice-actions">
        {latest.kind==='text' && <button type="button" disabled={busy} onClick={()=>actions.current?.simpler()}>再简单一点</button>}
        {narration.dialect !== 'mandarin' && <button type="button" onClick={speakInMandarin}>用普通话朗读回答</button>}
      </div>}
      {audioNote && <p role="status" className="reading-voice-hint">{audioNote}</p>}
      {dialectReply && !latest.spoken && !narrationVisible && <p role="status" className="reading-voice-hint">暂未生成{dialectName(speech,latest.dialect)}语音，可先阅读文字。</p>}
      {narrationVisible && <CloudNarration key={narration.serial+':'+narration.dialect} speech={speech}
        dialect={narration.dialect} text={narration.text} auto={narration.auto}
        controlRef={cloudStop} onStart={()=>actions.current?.cloudStarting()} onEnd={()=>{}}/>}
      {cloud && !busy && <CloudReadingSpeech speech={speech} controlRef={recorderReset}
        onTranscript={receiveRecording}
        onStart={()=>{actions.current?.stop();onAudioStart?.();}}/>}
      {review && <div className="reading-voice-cloud">
        <label>回复语音 <select aria-label="回复语音" value={replyDialect} onChange={event=>setReplyDialect(event.target.value)}>
          {voiceOptions.map(option=><option key={option.value} value={option.value}>
            {transcribed?.textOnly && option.value === UNKNOWN ? '只看文字（可选择朗读语音）' : option.label}
          </option>)}
        </select></label>
        <p className="reading-voice-hint">{transcribed ? transcribed.note || methodNote(transcribed.dialectMethod)
          : '浏览器唤醒只提供文字，不判断口音。要用方言回答，请在上方选择，或使用方言录音。'}</p>
      </div>}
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
