import React, {useEffect, useRef, useState} from 'react';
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
  const [simplified,setSimplified] = useState(null);
  const [current,setCurrent] = useState(0);
  const speaker = useRef(null);
  const request = useRef(null);
  const screenArticle = useRef(null);
  const outline = article ? makeOutline(article.text) : [];

  useEffect(()=>()=>speaker.current?.stop(),[]);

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
  function openArticle(next) {
    stop();
    request.current?.abort();
    request.current = null;
    setArticle(next);
    setEdition(n=>n+1);
    setSelection(null);
    setMode('origin');
    setSimplified(null);
    setCurrent(0);
    setView(next ? 'reading' : 'start');
    setNotice('');
    setModal('');
    window.getSelection()?.removeAllRanges();
    window.scrollTo({top:0});
  }
  function speak() {
    if (speaking) {stop();return;}
    if (!article) return;
    window.dispatchEvent(new Event('reading-audio-start'));
    setNotice('');
    const result = readAloud(article.text,{rate:RATE_VALUES[prefs.rate] || 1,
      onEnd:message=>{speaker.current = null;setSpeaking(false);if(message)setNotice(message);}});
    if (result.status === 'error') {setNotice(result.message);return;}
    speaker.current = result;
    setSpeaking(true);
  }

  function firstVisibleParagraph() {
    for (const element of document.querySelectorAll('[id^="paragraph-"]')) {
      if (element.getBoundingClientRect().bottom > 130) return Number(element.id.split('-')[1]) || 1;
    }
    return current || 1;
  }
  function restorePosition(number) {
    requestAnimationFrame(()=>{
      document.getElementById('paragraph-'+number)?.scrollIntoView({block:'start'});
    });
  }
  async function loadSimplified(keep) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setSimplified({status:'loading'});
    const result = await postJSON('/api/simplify',{text:article.text},{signal:controller.signal,timeout:120000});
    if (controller.signal.aborted) return;
    setSimplified(result.status === 'ok' ? result : {status:'error',message:result.message});
    restorePosition(keep);
  }
  function switchMode(next) {
    if (next === mode || !article) return;
    const keep = firstVisibleParagraph();
    setMode(next);
    if (next === 'plain' && (!simplified || simplified.status === 'error')) loadSimplified(keep);
    else restorePosition(keep);
  }
  function jumpParagraph(offset) {
    const target = Math.max(1,Math.min(outline.length,(current || 1) + offset));
    document.getElementById('paragraph-'+target)?.scrollIntoView({block:'center'});
    setCurrent(target);
  }
  function clear() {
    clearFlowerHistory();
    clearPrefs();
    setPrefs({...DEFAULT_PREFS});
    openArticle(null);
    setNotice('本次阅读内容与阅读设置已清空。');
  }

  const style = {'--reader-font-size':prefs.fontSize+'px','--reader-line-height':String(prefs.lineHeight),
    '--reader-tracking':'0em','--reader-para':prefs.paragraphGap === 'wide' ? '1.7em' : '1em'};
  return <div className="studio" data-background={prefs.background} style={style}>
    <a className="skip" href="#main">跳到正文</a>
    <header className="mast"><div className="mast-inner">
      <div className="row">
        <div className="brand"><MascotAvatar/>明白 AI</div>
        <div className="mast-actions">
          {view === 'reading' && <button className="subtle" onClick={()=>setView('start')}>返回</button>}
          <button onClick={()=>setModal('settings')}>阅读设置</button>
          {!prefs.focus && <button className="subtle" onClick={()=>setModal('privacy')}>隐私与数据</button>}
        </div>
      </div>
      {view === 'reading' && <div className="reading-bar">
        <span className="reading-title">{article.title}</span>
        <div className="segmented" role="tablist" aria-label="阅读版本">
          <button role="tab" aria-selected={mode==='origin'} onClick={()=>switchMode('origin')}>原文</button>
          <button role="tab" aria-selected={mode==='plain'} onClick={()=>switchMode('plain')}>
            简明版<small>（AI 整理）</small></button>
        </div>
      </div>}
    </div></header>
    {view === 'start'
      ? <StartPage onRead={openArticle} notice={notice}/>
      : <main className="desk"><div id="main" className="desk-grid">
        <section className="paper" ref={screenArticle} aria-label="阅读区">
          <div className="paper-meta">
            <span className="category">{article.category}</span>
            <span>{article.isSample ? '编辑示例' : '本地原文'} · {outline.length} 段</span>
            {!prefs.focus && <button className="subtle" style={{marginLeft:'auto'}}
              onClick={()=>setModal('edit')}>编辑原文</button>}
          </div>
          {mode === 'plain' && (simplified?.status === 'loading'
            ? <p className="ai-note">正在整理简明版…</p>
            : simplified?.status === 'error'
              ? <p className="ai-note">简明版没生成成功：{simplified.message}
                  <button onClick={()=>loadSimplified(firstVisibleParagraph())}>重试</button>
                  <button className="subtle" onClick={()=>switchMode('origin')}>先读原文</button></p>
              : <p className="ai-note">简明版由 AI 整理，保留关键数字、条件与适用范围；如有出入以原文为准。</p>)}
          <ArticleReader key={edition} title={article.title} text={article.text}
            mode={mode} simplified={simplified?.status === 'ok' ? simplified : null}
            marked={prefs.hints} onMarkedChange={value=>updatePrefs({hints:value})}
            tracking={prefs.tracking} focusMode={prefs.focus}
            onSelection={setSelection} onEdit={()=>setModal('edit')}/>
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
        screenArticle={screenArticle}
        visibleParagraph={firstVisibleParagraph} rate={RATE_VALUES[prefs.rate] || 1}
        onAudioStart={()=>{stop();window.dispatchEvent(new Event('reading-voice-start'));}}/>
      <nav className="toolbar" aria-label="阅读工具">
        <button onClick={speak}>{speaking ? '暂停朗读' : '朗读全文'}</button>
        <button className="toolbar-toggle" aria-pressed={prefs.hints}
          onClick={()=>updatePrefs({hints:!prefs.hints})}>词语提示</button>
        {prefs.tracking && <>
          <button aria-label="上一段" onClick={()=>jumpParagraph(-1)}>上一段‹</button>
          <button aria-label="下一段" onClick={()=>jumpParagraph(1)}>›下一段</button></>}
      </nav>
    </main>}
    {modal && <Modal title={{settings:'阅读设置',edit:'编辑原文',privacy:'隐私与数据'}[modal]} onClose={()=>setModal('')}>
      {modal === 'settings'
        ? <SettingsPanel prefs={prefs} onChange={updatePrefs} onReset={resetPrefs}/>
        : modal === 'privacy'
          ? <div className="privacy-body">
              <p>文章、选区和阅读状态只保留在当前页面。阅读设置只保存在这台设备的浏览器里，清空时会一起移除。</p>
              <p>请求 AI 解释会发送选中文字和附近原文；切换“简明版”会把整篇文章发送给配置的模型服务。语音识别由浏览器提供；截图只在你确认后发送一次，服务端不保存。</p>
              <p>查询知乎仅发送卡片上展示的检索词。文件在本机读取，朗读使用设备本地语音。</p>
              <button onClick={clear}>清空本次阅读数据</button></div>
          : <Editor article={article} onRead={openArticle} onClose={()=>setModal('')}/>}
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')).render(<Studio/>);
