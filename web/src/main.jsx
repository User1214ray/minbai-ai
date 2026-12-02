import React, {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import ArticleReader from './ArticleReader.jsx';
import AssistPanel from './AssistPanel.jsx';
import Editor from './Editor.jsx';
import Modal from './Modal.jsx';
import ReadingVoice from './ReadingVoice.jsx';
import SettingsPanel from './SettingsPanel.jsx';
import StartPage from './StartPage.jsx';
import {MascotAvatar} from './Mascot.jsx';
import {makeOutline, readAloud} from './workspace.js';
import {DEFAULT_PREFS, RATE_VALUES, clearPrefs, loadPrefs, savePrefs} from './prefs.js';
import {clearFlowerHistory} from './mascotFlower.js';
import {postJSON} from './assist.js';
import {applyPlainBatch, nearestPlainBatch, plainParagraphs, planPlainReading} from './plainReading.js';
import {loadReadingSession,saveReadingSession} from './readingSession.js';
import './studio.css';

function Studio() {
  const [prefs,setPrefs] = useState(loadPrefs);
  const [article,setArticle] = useState(null);
  const [view,setView] = useState('start');
  const [edition,setEdition] = useState(0);
  const [modal,setModal] = useState('');
  const [notice,setNotice] = useState('');
  const [speaking,setSpeaking] = useState(false);
  const [selection,setSelection] = useState(null);
  const [mode,setMode] = useState('origin');
  const [tabFocus,setTabFocus] = useState('origin');
  const [plain,setPlain] = useState({values:new Map(),done:new Set(),busy:false,error:''});
  const [paragraphRequest,setParagraphRequest] = useState(null);
  const [bookmark,setBookmark] = useState(loadReadingSession);
  const [remember,setRemember] = useState(false);
  const [current,setCurrent] = useState(0);
  const speaker = useRef(null);
  const request = useRef(null);
  const screenArticle = useRef(null);
  const readingAnchor = useRef(null);
  const outline = useMemo(()=>article ? makeOutline(article.text) : [],[article]);
  const plan = useMemo(()=>planPlainReading(article?.text || ''),[article]);
  const simplified = useMemo(()=>plainParagraphs(plan,plain.values),[plan,plain.values]);
  useLayoutEffect(()=>{
    const anchor = readingAnchor.current;
    readingAnchor.current = null;
    if (!anchor || window.scrollY!==anchor.scroll) return;
    const top = document.getElementById(anchor.id)?.getBoundingClientRect().top;
    if (top!==undefined && Math.abs(top-anchor.top)>1) window.scrollBy(0,top-anchor.top);
  },[mode,simplified]);

  useEffect(()=>{
    globalThis.speechSynthesis?.getVoices?.();
    window.addEventListener('reading-all-stop',stop);
    return ()=>{
      window.removeEventListener('reading-all-stop',stop);
      speaker.current?.stop();
      request.current?.abort();
    };
  },[]);
  useEffect(()=>{
    if (!remember || !article || view!=='reading') return;
    const save = ()=>saveReadingSession({article,paragraph:firstVisibleParagraph()});
    function hidden() {if (document.hidden) save();}
    window.addEventListener('pagehide',save);
    document.addEventListener('visibilitychange',hidden);
    return ()=>{
      window.removeEventListener('pagehide',save);
      document.removeEventListener('visibilitychange',hidden);
    };
  },[remember,article,view,current]);

  function stop() {
    speaker.current?.stop();
    speaker.current = null;
    setSpeaking(false);
  }
  function updatePrefs(partial) {
    setPrefs(prev => {
      const next = {...prev,...partial};
      savePrefs(next);
      return next;
    });
  }
  function resetPrefs() {
    clearPrefs();
    setPrefs({...DEFAULT_PREFS});
    setNotice('阅读设置已恢复默认。');
  }
  function openArticle(next, paragraph = 1, resume = false) {
    stop();
    request.current?.abort();
    request.current = null;
    setArticle(next);
    setEdition(n=>n+1);
    setSelection(null);
    setMode('origin');
    setTabFocus('origin');
    setPlain({values:new Map(),done:new Set(),busy:false,error:''});
    setParagraphRequest(null);
    setRemember(resume);
    setCurrent(paragraph);
    setView(next ? 'reading' : 'start');
    setNotice('');
    setModal('');
    window.getSelection()?.removeAllRanges();
    window.scrollTo({top:0});
    if (next && paragraph>1) restorePosition(paragraph);
  }
  function speak(scope) {
    if (speaking === scope) {stop();return;}
    if (!article) return;
    if (speaking) stop();
    window.dispatchEvent(new Event('reading-audio-start'));
    setNotice('');
    const number = firstVisibleParagraph();
    const text = scope==='article' ? article.text : document.getElementById('paragraph-'+number)?.textContent;
    if (!text?.trim()) {setNotice('当前没有可朗读的段落。');return;}
    const result = readAloud(text,{rate:RATE_VALUES[prefs.rate] || 1,
      onEnd:message=>{speaker.current = null;setSpeaking(false);if(message)setNotice(message);}});
    if (result.status === 'error') {setNotice('设备暂时不能朗读中文。你可以继续读原文或使用简明版。');return;}
    speaker.current = result;
    setSpeaking(scope);
  }

  function firstVisibleParagraph() {
    const top = document.querySelector('.mast')?.getBoundingClientRect().bottom || 0;
    const bottom = document.querySelector('.toolbar')?.getBoundingClientRect().top || innerHeight;
    let nearest = 1;
    for (const element of screenArticle.current?.querySelectorAll('[id^="paragraph-"]') || []) {
      const rect = element.getBoundingClientRect();
      const number = Number(element.id.split('-')[1]) || 1;
      if (rect.bottom>top && rect.top<bottom) return number;
      if (rect.top<top) nearest=number;
    }
    return nearest;
  }
  function keepReadingAnchor(number) {
    const element = document.getElementById('paragraph-'+number);
    if (element && window.scrollY>0) readingAnchor.current = {
      id:element.id,top:element.getBoundingClientRect().top,scroll:window.scrollY,
    };
  }
  function restorePosition(number) {
    requestAnimationFrame(()=>{
      document.getElementById('paragraph-'+number)?.scrollIntoView({block:'start'});
    });
  }
  async function loadSimplified(keep) {
    if (request.current) return;
    const index = nearestPlainBatch(plan.batches,plain.done,keep);
    if (index<0) return;
    const batch = plan.batches[index];
    const controller = new AbortController();
    request.current = controller;
    setPlain(previous=>({...previous,busy:true,error:''}));
    const result = await postJSON('/api/simplify',{text:batch.map(piece=>piece.text).join('\n')},
      {signal:controller.signal,timeout:35000});
    if (controller.signal.aborted) return;
    request.current = null;
    if (result.status==='ok' && Array.isArray(result.paragraphs)) keepReadingAnchor(firstVisibleParagraph());
    setPlain(previous=>result.status==='ok' && Array.isArray(result.paragraphs) ? {
      values:applyPlainBatch(previous.values,batch,result),done:new Set([...previous.done,index]),busy:false,error:'',
    } : {...previous,busy:false,error:result.message || '这部分暂时无法简化。'});
  }
  function switchMode(next) {
    if (next === mode || !article) return;
    const keep = firstVisibleParagraph();
    keepReadingAnchor(keep);
    setMode(next);
    setTabFocus(next);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    if (next === 'plain' && !plain.done.size) loadSimplified(keep);
    if (next === 'origin' && request.current) {
      request.current.abort();
      request.current = null;
      setPlain(previous=>({...previous,busy:false}));
    }
  }
  function jumpParagraph(offset) {
    const target = Math.max(1,Math.min(outline.length,(current || firstVisibleParagraph()) + offset));
    document.getElementById('paragraph-'+target)?.scrollIntoView({block:'center'});
    setCurrent(target);
  }
  function clear() {
    clearFlowerHistory();
    clearPrefs();
    saveReadingSession(null);
    setBookmark(null);
    setPrefs({...DEFAULT_PREFS});
    openArticle(null);
    setNotice('本次阅读内容与阅读设置已清空。');
  }

  function rememberSession(value) {
    const entry = value ? {article,paragraph:firstVisibleParagraph()} : null;
    if (!saveReadingSession(entry)) {setNotice('浏览器暂时不能保存阅读进度。');return;}
    setRemember(value);
    setBookmark(entry);
  }

  function returnHome() {
    if (remember) rememberSession(true);
    stop();
    request.current?.abort();
    request.current = null;
    setView('start');
  }

  function moveTab(event) {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key==='Home' ? 'origin' : event.key==='End' ? 'plain' :
      event.target.id==='reading-tab-origin' ? 'plain' : 'origin';
    setTabFocus(next);
    document.getElementById('reading-tab-'+next)?.focus();
  }

  const style = {'--reader-font-size':prefs.fontSize+'px','--reader-line-height':String(prefs.lineHeight),
    '--reader-tracking':'0em','--reader-para':prefs.paragraphGap === 'wide' ? '1.7em' : '1em'};
  return <div className="studio" data-background={prefs.background} style={style}>
    <a className="skip" href="#main">跳到正文</a>
    <header className="mast"><div className="mast-inner">
      <div className="row">
        <div className="brand"><MascotAvatar/>明白 AI</div>
        <div className="mast-actions">
          {view === 'reading' && <button className="subtle" onClick={returnHome}>返回</button>}
          <button onClick={()=>setModal('settings')}>阅读设置</button>
          {!prefs.focus && <button className="subtle" onClick={()=>setModal('privacy')}>隐私与数据</button>}
        </div>
      </div>
      {view === 'reading' && <div className="reading-bar">
        <span className="reading-title">{article.title}</span>
        <div className="segmented" role="tablist" aria-label="阅读版本" onKeyDown={moveTab}>
          <button id="reading-tab-origin" role="tab" aria-controls="reader-panel" tabIndex={tabFocus==='origin' ? 0 : -1}
            aria-selected={mode==='origin'} onClick={()=>switchMode('origin')}>原文</button>
          <button id="reading-tab-plain" role="tab" aria-controls="reader-panel" tabIndex={tabFocus==='plain' ? 0 : -1}
            aria-selected={mode==='plain'} onClick={()=>switchMode('plain')}>
            简明版<small>（AI 整理）</small></button>
        </div>
      </div>}
    </div></header>
    {view === 'start'
      ? <StartPage onRead={openArticle} notice={notice}
          onResume={bookmark ? ()=>openArticle(bookmark.article,bookmark.paragraph,true) : undefined}/>
      : <main id="main" tabIndex={-1} className="desk"><div className="desk-grid">
        <section className="paper" ref={screenArticle} id="reader-panel" role="tabpanel"
          aria-labelledby={'reading-tab-'+mode} tabIndex={0}>
          <div className="paper-meta">
            <span className="category">{article.category}</span>
            <span>{article.isSample ? '编辑示例' : '本地原文'} · {outline.length} 段</span>
            <button className="subtle" onClick={()=>speak('article')}>{speaking==='article' ? '停止全文朗读' : '朗读全文'}</button>
            {!prefs.focus && <button className="subtle" style={{marginLeft:'auto'}}
              onClick={()=>setModal('edit')}>编辑原文</button>}
          </div>
          {mode === 'plain' && <div className="ai-note">
            <span role="status">{plain.busy ? '正在简化，仍可阅读原文。' : plain.error ||
              (plain.values.size ? '简明版由 AI 整理。未改写的内容保留原文。' :
                plan.batches.length ? '当前显示原文。' : '这段缺少可安全拆分的位置，继续显示原文。')}</span>
            {!plain.busy && plain.done.size<plan.batches.length && <button
              onClick={()=>loadSimplified(firstVisibleParagraph())}>{plain.error ? '重试简化' : '继续简化'}</button>}
            {plain.error && <button className="subtle" onClick={()=>switchMode('origin')}>返回原文</button>}
          </div>}
          <ArticleReader key={edition} title={article.title} text={article.text}
            mode={mode} simplified={simplified}
            marked={prefs.hints} onMarkedChange={value=>updatePrefs({hints:value})}
            tracking={prefs.tracking} focusMode={prefs.focus}
            onSelection={setSelection} onEdit={()=>setModal('edit')}/>
          {prefs.tracking && <div className="actions" aria-label="段落导航">
            <button onClick={()=>jumpParagraph(-1)}>上一段</button><button onClick={()=>jumpParagraph(1)}>下一段</button>
          </div>}
          {!prefs.focus && mode === 'origin' && outline.length>0 &&
            <details className="outline"><summary>文章结构图 · {outline.length} 段</summary>
              <div className="tree-root">{article.title}</div>
              <ol>{outline.map((line,i)=><li key={i}><a href={'#paragraph-'+(i+1)}
                onClick={()=>setCurrent(i+1)}><small>第 {i+1} 段</small>{line}</a></li>)}</ol></details>}
        </section>
        {!prefs.focus && <AssistPanel key={edition} selection={selection}/>}
      </div>
      <p role="status" className="notice" style={{maxWidth:760,margin:'14px auto 0'}}>{notice}</p>
      <ReadingVoice key={edition} text={article.text} selection={selection}
        screenArticle={screenArticle} paragraphRequest={paragraphRequest}
        visibleParagraph={firstVisibleParagraph} rate={RATE_VALUES[prefs.rate] || 1}
        onAudioStart={()=>{stop();window.dispatchEvent(new Event('reading-voice-start'));}}/>
      <nav className="toolbar" aria-label="阅读工具">
        <button onClick={()=>speak('paragraph')}>{speaking==='paragraph' ? '停止本段朗读' : '朗读本段'}</button>
        <button onClick={()=>setParagraphRequest({number:firstVisibleParagraph()})}>解释本段</button>
        <button className="toolbar-toggle" aria-pressed={prefs.hints}
          onClick={()=>updatePrefs({hints:!prefs.hints})}>词语提示</button>
      </nav>
    </main>}
    {modal && <Modal title={{settings:'阅读设置',edit:'编辑原文',privacy:'隐私与数据'}[modal]} onClose={()=>setModal('')}>
      {modal === 'settings'
        ? <SettingsPanel prefs={prefs} onChange={updatePrefs} onReset={resetPrefs}
            remember={remember} onRemember={view==='reading' ? rememberSession : undefined}/>
        : modal === 'privacy'
          ? <div className="privacy-body">
              <p>问答只保留在当前阅读中。开启「记住阅读进度」后，原文和段落位置会保存在当前浏览器标签页。清空时会一起移除。</p>
              <p>请求 AI 解释会发送相关原文及最近几轮文字问答。切换「简明版」会发送待简化的段落。语音唤醒由浏览器处理，只返回文字。点「发送转写」或「发送录音并提问」才会把本轮录音发给阿里云。云端朗读只发送要朗读的回答。截图只在你确认后发送一次，服务端不保存。</p>
              <p>查询知乎仅发送卡片上展示的检索词。文件在本机读取，朗读可用设备本地语音或云端语音。</p>
              <button onClick={clear}>清空本次阅读数据</button></div>
          : <Editor article={article} onRead={openArticle} onClose={()=>setModal('')}/>}
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')).render(<Studio/>);
