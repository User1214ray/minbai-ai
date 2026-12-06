import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {annotateArticle} from './concepts.js';
import {addDiscovered} from './discovered.js';
import {readAloud} from './workspace.js';
import {explainPassage} from './readerApi.js';
import PassageHelp from './PassageHelp.jsx';
import SourcePanel from './SourcePanel.jsx';
import {MascotAvatar} from './Mascot.jsx';
import './article.css';

function useSimpledCache() {
  const cache = useRef(new Map());
  return {get: term => cache.current.get(term),
    put: (term,value) => cache.current.set(term,value)};
}

function ConceptContent({concept, simpled, busy, failure, onSimpler, onDeep, onClose}) {
  const [notice,setNotice] = useState('');
  const speech = useRef(null);
  useEffect(()=>()=>speech.current?.stop(),[]);
  function speak() {
    if (speech.current) {speech.current.stop();speech.current = null;setNotice('');return;}
    const text = [concept.term,simpled?.plain ?? concept.plain,simpled?.contextual ?? concept.contextual,simpled?.example ?? concept.example]
      .filter(Boolean).join('。');
    const result = readAloud(text,{onEnd:message=>{speech.current = null;setNotice(message || '');}});
    if (result.status === 'ok') {speech.current = result;setNotice('正在朗读');}
    else setNotice(result.message);
  }
  return <>
    <header className="concept-header">
      <h3 id="card-title" tabIndex={-1}><MascotAvatar/>{concept.term}</h3>
      <div className="card-actions">
        <button onClick={speak}>{speech.current ? '停止朗读' : '朗读'}</button>
        <button onClick={()=>onClose(true)}>关闭</button>
      </div>
    </header>
    <p className="concept-plain">{simpled?.plain ?? concept.plain}</p>
    {simpled && <p className="hint">{simpled.grounding === 'zhihu' ? '结合知乎摘要的 AI 解释' : 'AI 解释 · 未引用知乎'}</p>}
    <h4>在这篇文章里</h4>
    <blockquote>{concept.quote}</blockquote>
    <p>{simpled?.contextual ?? concept.contextual}</p>
    {(simpled?.example || concept.example) && <details><summary>举个例子</summary><p>{simpled?.example ?? concept.example}</p></details>}
    <div className="actions">
      <button disabled={busy} onClick={onSimpler}>{busy ? '正在解释这个词…' : '再简单一点'}</button>
      <button onClick={onDeep}>结合原文深入理解</button>
    </div>
    {failure && <p role="status">{failure} <button onClick={onSimpler}>重试</button></p>}
    <div role="status">{notice}</div>
    {simpled?.grounding ? <section className="source-panel" aria-label="解释来源">
      <h4>解释来源</h4><p className="hint">{simpled.sourceNotice}</p>
      {simpled.sources?.map(source=><div key={source.url}>
        <a href={source.url} target="_blank" rel="noopener noreferrer">[{source.id}] {source.title} ↗</a>
        <details><summary>查看引用摘要（非全文）</summary><p>{source.summary}</p></details>
      </div>)}
    </section> : <><p className="hint">点击词语后，将向知乎查询这个概念，并把相关摘要与附近原文发送给模型生成解释。</p><SourcePanel query={concept.query}/></>}
  </>;
}

function ConceptCard({active, panel, onClose, onEnter, onLeave, onSimpler, onDeep,
  simpled, busy, failure}) {
  const [position,setPosition] = useState({});
  useLayoutEffect(() => {
    function place() {
      const rect = active.anchor.getBoundingClientRect();
      const height = panel.current.offsetHeight;
      const width = panel.current.offsetWidth;
      const down = rect.bottom + 5;
      const top = down + height <= window.innerHeight - 8 ? down : Math.max(8, rect.top - height - 5);
      setPosition({top,left:Math.max(8,Math.min(rect.left,window.innerWidth - width - 8))});
    }
    place();
    const resize = new ResizeObserver(place);
    resize.observe(panel.current);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  }, [active, panel]);
  return <aside id="concept-card" role="dialog" aria-labelledby="card-title" ref={panel}
    className="concept-card" style={position} onPointerEnter={onEnter} onPointerLeave={onLeave}
    onFocus={onEnter}>
    <ConceptContent concept={active.concept} simpled={simpled} busy={busy} failure={failure}
      onSimpler={()=>onSimpler(active.concept,active.paragraph)}
      onDeep={()=>onDeep(active.concept,active.paragraph,active.anchor)} onClose={onClose}/>
  </aside>;
}

function ConceptSheet({sheet, onClose, onSimpler, onDeep, simpled, busy, failure}) {
  const ref = useRef(null);
  useEffect(()=>{
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector('h3')?.focus({preventScroll:true});
    return ()=>dialog.close();
  },[]);
  function dismiss() {
    ref.current.close();
    onClose(true);
  }
  return <dialog ref={ref} aria-labelledby="card-title" className="sheet"
    onCancel={event=>{event.preventDefault();dismiss();}}
    onClick={event=>{
      if (event.target===ref.current && event.clientY<ref.current.getBoundingClientRect().top) dismiss();
    }}>
      <div className="sheet-grip" aria-hidden="true"/>
      <div className="sheet-scroll">
        <ConceptContent concept={sheet.concept} simpled={simpled} busy={busy}
          failure={failure} onSimpler={()=>onSimpler(sheet.concept,sheet.paragraph)}
          onDeep={()=>{ref.current.close();onDeep(sheet.concept,sheet.paragraph,sheet.anchor);}} onClose={dismiss}/>
      </div>
  </dialog>;
}

function excerptAround(paragraph, focus, from = paragraph.indexOf(focus)) {
  const index = Math.max(0, from);
  return paragraph.slice(Math.max(0,index-220), index+focus.length+220);
}

export default function ArticleReader({title, text, mode, simplified, marked, onMarkedChange, tracking, focusMode,
  onSelection, onEdit}) {
  const [extra,setExtra] = useState([]);
  const [discovery,setDiscovery] = useState('');
  const [active,setActive] = useState(null);
  const [sheet,setSheet] = useState(null);
  const [selection,setSelection] = useState(null);
  const [help,setHelp] = useState(null);
  const [notice,setNotice] = useState('');
  const [simpled,setSimpled] = useState(null);
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState('');
  const [current,setCurrent] = useState(0);
  const discoveryRequest = useRef(null);
  const explanationRequest = useRef(null);
  const body = useRef(null);
  const panel = useRef(null);
  const delay = useRef(0);
  const hover = useRef(0);
  const helpArea = useRef(null);
  const toggle = useRef(null);
  const cache = useSimpledCache();
  const paragraphs = useMemo(()=>addDiscovered(annotateArticle(text),extra),[text,extra]);

  useEffect(()=>()=>discoveryRequest.current?.abort(),[]);
  useEffect(()=>{setSimpled(null);setFailure('');},[text]);
  useEffect(()=>{
    clearTimeout(delay.current);
    clearTimeout(hover.current);
    setActive(null);
    setSheet(null);
    setHelp(null);
    setSelection(null);
  },[mode,text]);

  useEffect(()=>{
    if (!tracking || !body.current) return;
    const observer = new IntersectionObserver(entries=>{
      for (const entry of entries) if (entry.isIntersecting) {
        setCurrent(Number(entry.target.id.split('-')[1]) || 0);
      }
    },{rootMargin:'-35% 0px -55% 0px'});
    body.current.querySelectorAll('[id^="paragraph-"]').forEach(node=>observer.observe(node));
    return ()=>observer.disconnect();
  },[tracking,text,extra,mode]);

  function openCard(concept, paragraph, anchor, pinned) {
    clearTimeout(delay.current);
    clearTimeout(hover.current);
    setSheet(null);
    setActive({concept,paragraph,anchor,pinned});
    setSimpled(cache.get(concept.query + '\n' + paragraph) || null);
    setFailure('');
  }
  function hoverOpen(concept, paragraph, event) {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(hover.current);
    clearTimeout(delay.current);
    if (active?.pinned) return;
    const anchor = event.currentTarget;
    hover.current = setTimeout(()=>openCard(concept,paragraph,anchor,false),220);
  }
  function scheduleClose(event) {
    if (event.pointerType !== 'mouse' || active?.pinned) return;
    clearTimeout(hover.current);
    clearTimeout(delay.current);
    delay.current = setTimeout(()=>{
      if (!panel.current?.contains(document.activeElement)) setActive(null);
    },280);
  }
  function close(restore = false) {
    clearTimeout(delay.current);
    clearTimeout(hover.current);
    const anchor = active?.anchor || sheet?.anchor;
    setActive(null);
    setSheet(null);
    if (restore && anchor?.isConnected) anchor.focus({preventScroll:true});
  }
  useEffect(() => {
    if (!active) return;
    function outside(event) {
      if (!panel.current?.contains(event.target) && active.anchor !== event.target) setActive(null);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close(true);
      }
    }
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return () => {
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
    };
  }, [active]);
  useEffect(() => () => {clearTimeout(delay.current);clearTimeout(hover.current);}, []);

  const chosen = sheet || active;
  useEffect(() => {
    explanationRequest.current?.abort();
    setBusy(false);
    if (chosen && (sheet || active?.pinned)) simpler(chosen.concept, chosen.paragraph, 'plain');
    return () => explanationRequest.current?.abort();
  }, [chosen?.concept, chosen?.paragraph, active?.pinned, Boolean(sheet)]);

  async function simpler(concept, paragraph, mode = 'simpler') {
    explanationRequest.current?.abort();
    const request = new AbortController(); explanationRequest.current = request;
    const key = concept.query + '\n' + paragraph;
    if (mode === 'plain' && cache.get(key)) {setSimpled(cache.get(key));setBusy(false);return;}
    setBusy(true); setFailure('');
    const start = Math.max(0, paragraph.indexOf(concept.term) - 600);
    const context = paragraph.slice(start, start + 1600);
    const result = await explainPassage({focus:concept.term,context,mode,query:concept.query}, {signal:request.signal});
    if (request.signal.aborted || explanationRequest.current !== request) return;
    setBusy(false);
    if (result.status === 'ok') {
      cache.put(key,result); setSimpled(result);
    } else setFailure(result.message);
  }

  async function discover() {
    const request = new AbortController();
    discoveryRequest.current = request;
    setDiscovery('正在识别…');
    const timer = setTimeout(()=>request.abort(),35000);
    try {
      const response = await fetch('/api/concepts',{method:'POST',headers:{'Content-Type':'application/json'},
        cache:'no-store',signal:request.signal,body:JSON.stringify({text})});
      const data = await response.json();
      if (!response.ok || data.status!=='ok') {setDiscovery(data.message || '识别服务暂不可用。');return;}
      setExtra(data.cards);
      setDiscovery('识别完成，适合标记的概念已合并到原文。');
    } catch {setDiscovery('识别中断或超时，可以继续阅读。');}
    finally {clearTimeout(timer);}
  }

  function captureSelection() {
    const currentSelection = window.getSelection();
    if (!currentSelection?.rangeCount || currentSelection.isCollapsed) return;
    const range = currentSelection.getRangeAt(0);
    if (!body.current?.contains(range.startContainer) || !body.current.contains(range.endContainer)) return;
    const startParagraph = range.startContainer.parentElement?.closest('.reader-paragraph');
    const endParagraph = range.endContainer.parentElement?.closest('.reader-paragraph');
    const sameParagraph = startParagraph && startParagraph === endParagraph;
    const source = sameParagraph ? startParagraph : body.current;
    const sourceText = source.textContent;
    const focus = range.toString().trim();
    if (!focus) return;
    if (Array.from(focus).length > 400) {
      setSelection(null);
      onSelection?.(null);
      setNotice('每次可解释 400 字，请缩短选段。');
      return;
    }
    const before = document.createRange();
    before.selectNodeContents(source);
    before.setEnd(range.startContainer, range.startOffset);
    const context = excerptAround(sourceText,focus,before.toString().length);
    setSelection({focus,context});
    onSelection?.({focus,context});
    setNotice('');
  }
  useEffect(() => {
    document.addEventListener('selectionchange',captureSelection);
    return () => document.removeEventListener('selectionchange',captureSelection);
  }, [text]);

  function showHelp(focus, contextOrParagraph, anchor) {
    const context = contextOrParagraph.includes(focus) ? contextOrParagraph : excerptAround(contextOrParagraph,focus);
    setHelp({focus,context,anchor:anchor || active?.anchor || sheet?.anchor});
    close(false);
    requestAnimationFrame(()=>helpArea.current?.focus());
  }
  function closeHelp() {
    const anchor = help?.anchor;
    setHelp(null);
    if (anchor?.isConnected) anchor.focus({preventScroll:true});
    else toggle.current?.focus({preventScroll:true});
  }

  return <article className="article-reader" aria-labelledby="article-title">
    <h2 id="article-title">{title}</h2>
    {!focusMode && <div className="article-options">
      <label><input type="checkbox" checked={marked} ref={toggle}
        onChange={event=>onMarkedChange?.(event.target.checked)}/>词语提示</label>
      <button className="subtle" onClick={onEdit}>编辑原文</button>
    </div>}
    <div className="article-prose" ref={body} onPointerUp={captureSelection} onKeyUp={captureSelection}>
          {paragraphs.map(({number,parts},i) => number
            ? <p key={i} id={'paragraph-'+number}
                className={'reader-paragraph' + (tracking && current===number ? ' is-current' : '')}>
                {mode==='plain' && simplified?.get(number)?.changed ? simplified.get(number).text :
                  parts.map(({text:value,concept},j) => concept && marked
                  ? <button className="concept-term" key={j} type="button" aria-haspopup="dialog"
                      aria-expanded={active?.concept === concept || sheet?.concept === concept}
                      aria-controls={active?.concept === concept ? 'concept-card' : undefined}
                      onPointerEnter={event=>hoverOpen(concept,parts.map(p=>p.text).join(''),event)}
                      onPointerLeave={scheduleClose}
                      onClick={event=>{
                        const paragraph = parts.map(p=>p.text).join('');
                        // 点击事件是 MouseEvent，没有 pointerType；能不能用悬浮卡片只看视口与悬停能力，
                        // 否则桌面上的每一次点击都会掉进移动端的底部面板。
                        if (matchMedia('(hover:hover)').matches && matchMedia('(min-width:761px)').matches) {
                          openCard(concept,paragraph,event.currentTarget,true);
                          if (event.detail===0) requestAnimationFrame(()=>panel.current?.querySelector('h3')?.focus({preventScroll:true}));
                        } else {
                          setActive(null);
                          setSheet({concept,paragraph,anchor:event.currentTarget});
                          setSimpled(cache.get(concept.query + '\n' + paragraph) || null);
                          setFailure('');
                        }
                      }}>{value}</button>
                  : value)}</p>
            : <React.Fragment key={i}>{parts.map(part=>part.text).join('')}</React.Fragment>)}
        </div>
    {active && <ConceptCard key={active.concept.query} active={active} panel={panel}
      onClose={close} onEnter={()=>clearTimeout(delay.current)} onLeave={scheduleClose}
      onSimpler={simpler} onDeep={(concept,paragraph,anchor)=>showHelp(concept.term,paragraph,anchor)}
      simpled={simpled} busy={busy} failure={failure}/>}
    {sheet && <ConceptSheet key={sheet.concept.query} sheet={sheet} onClose={close}
      onSimpler={simpler} onDeep={(concept,paragraph,anchor)=>showHelp(concept.term,paragraph,anchor)}
      simpled={simpled} busy={busy} failure={failure}/>}
    {mode === 'origin' && !focusMode && <details className="passage-picker">
      <summary>识别更多概念</summary>
      <p>这会将当前文章发送给配置的模型服务，为原文补充少量概念卡。</p>
      <button disabled={discovery==='正在识别…'} onClick={discover}>发送原文识别概念</button>
      <p role="status">{discovery}</p></details>}
    {notice && <p role="status">{notice}</p>}
    {selection && mode === 'origin' && <button className="explain-selection"
      onClick={event=>showHelp(selection.focus,selection.context,event.currentTarget)}>解释选中文字</button>}
    {mode === 'origin' && !focusMode && <details className="passage-picker"><summary>选择段落来解释</summary>
      <ol>{paragraphs.filter(p=>p.number).map(p=>{
        const line = p.parts.map(part=>part.text).join('');
        return <li key={p.number}><button onClick={event=>{
          const chars = Array.from(line);
          if (chars.length > 400) {
            setNotice('这一段超过 400 字，请在原文中选中要解释的部分。');
            return;
          }
          showHelp(line,line,event.currentTarget);
        }}>第 {p.number} 段 · {Array.from(line.trim()).slice(0,18).join('')}</button></li>;
      })}</ol></details>}
    {help && <div ref={helpArea} tabIndex={-1}>
      <PassageHelp focus={help.focus} context={help.context} onClose={closeHelp}/></div>}
  </article>;
}
