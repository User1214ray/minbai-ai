import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {annotateArticle} from './concepts.js';
import {addDiscovered} from './discovered.js';
import {readAloud} from './workspace.js';
import PassageHelp from './PassageHelp.jsx';
import SourcePanel from './SourcePanel.jsx';
import './article.css';

function ConceptCard({active, panel, onClose, onExplain, onEnter, onLeave}) {
  const {concept, anchor, paragraph} = active;
  const [position, setPosition] = useState({});
  const [notice, setNotice] = useState('');
  const speech = useRef(null);
  const dismiss = useRef(null);
  useEffect(() => () => speech.current?.stop(), []);
  useLayoutEffect(() => {
    function place() {
      const rect = anchor.getBoundingClientRect();
      const height = panel.current.offsetHeight;
      const width = panel.current.offsetWidth;
      const gap = 5;
      const down = rect.bottom + gap;
      const top = down + height <= window.innerHeight - 8 ? down : Math.max(8, rect.top - height - gap);
      setPosition({top, left:Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))});
    }
    place();
    if (active.moveFocus) dismiss.current?.focus({preventScroll:true});
    const resize = new ResizeObserver(place);
    resize.observe(panel.current);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  }, [active, anchor, panel]);

  function speak() {
    if (speech.current) {
      speech.current.stop();
      speech.current = null;
      setNotice('');
      return;
    }
    const result = readAloud([concept.term, concept.plain, concept.contextual, concept.example].filter(Boolean).join('。'), {
      onEnd(message) {speech.current = null; setNotice(message || '');},
    });
    if (result.status === 'ok') {
      speech.current = result;
      setNotice('正在朗读');
    } else setNotice(result.message);
  }
  return <aside id="concept-card" role="dialog" aria-labelledby="card-title" ref={panel}
    className="concept-card" style={position} onPointerEnter={onEnter} onPointerLeave={onLeave}
    onFocus={onEnter}>
    <header><div><small>{concept.source}</small><h3 id="card-title">{concept.term}</h3></div>
      <button ref={dismiss} aria-label="关闭概念卡片" onClick={()=>onClose(true)}>关闭</button></header>
    <p className="concept-plain">{concept.plain}</p>
    <h4>在这一段里</h4><blockquote>{concept.quote}</blockquote><p>{concept.contextual}</p>
    {concept.example && <><h4>举个例子</h4><p>{concept.example}</p></>}
    <div className="actions"><button onClick={speak}>{speech.current ? '停止朗读' : '朗读释义'}</button>
      <button onClick={()=>onExplain(concept.term, paragraph)}>结合原文深入理解</button></div>
    <div role="status">{notice}</div>
    <SourcePanel query={concept.query}/>
  </aside>;
}

function excerptAround(paragraph, focus, from = paragraph.indexOf(focus)) {
  const index = Math.max(0, from);
  return paragraph.slice(Math.max(0,index-220), index+focus.length+220);
}

export default function ArticleReader({title, text, onEdit, onSelection}) {
  const [extra,setExtra] = useState([]);
  const [discovery,setDiscovery] = useState('');
  const discoveryRequest = useRef(null);
  const paragraphs = useMemo(()=>addDiscovered(annotateArticle(text),extra),[text,extra]);
  useEffect(()=>()=>discoveryRequest.current?.abort(),[]);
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
      setMarked(true);
      setDiscovery('识别完成，适合标记的概念已合并到原文。');
    } catch {setDiscovery('识别中断或超时，可以继续阅读。');}
    finally {clearTimeout(timer);}
  }
  const [marked,setMarked] = useState(true);
  const [active,setActive] = useState(null);
  const [selection,setSelection] = useState(null);
  const [help,setHelp] = useState(null);
  const [notice,setNotice] = useState('');
  const body = useRef(null);
  const panel = useRef(null);
  const delay = useRef(0);
  const helpArea = useRef(null);
  const toggle = useRef(null);

  function cancelClose() { clearTimeout(delay.current); }
  function close(restore = false) {
    cancelClose();
    setActive(null);
    if (restore) active?.anchor.focus({preventScroll:true});
  }
  function scheduleClose(event) {
    if (event.pointerType !== 'mouse' || active?.pinned) return;
    cancelClose();
    delay.current = setTimeout(() => {
      if (!panel.current?.contains(document.activeElement)) setActive(null);
    }, 280);
  }
  function open(concept, paragraph, event, pinned = false) {
    if (!pinned && (event.pointerType !== 'mouse' || !matchMedia('(hover:hover)').matches || active?.pinned)) return;
    cancelClose();
    setActive({concept,paragraph,anchor:event.currentTarget,pinned,moveFocus:pinned && event.detail === 0});
  }
  useEffect(() => {
    if (!active) return;
    function outside(event) {
      if (!panel.current?.contains(event.target) && active.anchor !== event.target) setActive(null);
    }
    function escape(event) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setActive(null);
        active.anchor.focus({preventScroll:true});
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
  useEffect(() => () => clearTimeout(delay.current), []);

  function captureSelection() {
    const current = window.getSelection();
    if (!current?.rangeCount || current.isCollapsed) return;
    const range = current.getRangeAt(0);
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

  function showHelp(focus, paragraph, anchor) {
    const selected = {focus,context:excerptAround(paragraph,focus)};
    setHelp({...selected, anchor:anchor || active?.anchor});
    close();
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
    <div className="article-options"><label><input type="checkbox" checked={marked} ref={toggle}
      onChange={event=>{close();setMarked(event.target.checked);}}/>标记关键概念</label>
      <button className="subtle" onClick={onEdit}>编辑原文</button></div>
    <div className="article-prose" ref={body} onPointerUp={captureSelection} onKeyUp={captureSelection}>
      {paragraphs.map(({number,parts},i) => number ?
        <p key={i} id={'paragraph-'+number} className="reader-paragraph">{parts.map(({text:value,concept},j) =>
          concept && marked ? <button className="concept-term" key={j} type="button" aria-haspopup="dialog"
            aria-expanded={active?.concept === concept} aria-controls={active?.concept === concept ? 'concept-card' : undefined}
            onPointerEnter={event=>open(concept,parts.map(p=>p.text).join(''),event)}
            onPointerLeave={scheduleClose} onClick={event=>open(concept,parts.map(p=>p.text).join(''),event,true)}>{value}</button> : value)}</p>
        : <React.Fragment key={i}>{parts.map(part=>part.text).join('')}</React.Fragment>)}
    </div>
    {active && <ConceptCard key={active.concept.query} active={active} panel={panel} onClose={close}
      onExplain={showHelp} onEnter={cancelClose} onLeave={scheduleClose}/>}
    <details className="passage-picker"><summary>识别更多概念</summary>
      <p>这会将当前文章发送给配置的模型服务，为原文补充少量概念卡。</p>
      <button disabled={discovery==='正在识别…'} onClick={discover}>发送原文识别概念</button>
      <p role="status">{discovery}</p></details>
    {notice && <p role="status">{notice}</p>}
    {selection && <button className="explain-selection" onClick={e=>showHelp(selection.focus, selection.context, e.currentTarget)}>解释选中文字</button>}
    <details className="passage-picker"><summary>选择段落来解释</summary><ol>{paragraphs.filter(p=>p.number).map(p=>{
      const line = p.parts.map(part=>part.text).join('');
      return <li key={p.number}><button onClick={e=>{
        const chars = Array.from(line);
        if (chars.length > 400) {
          setNotice('这一段超过 400 字，请在原文中选中要解释的部分。');
          return;
        }
        showHelp(line,line,e.currentTarget);
      }}>第 {p.number} 段 · {Array.from(line.trim()).slice(0,18).join('')}</button></li>;
    })}</ol></details>
    {help && <div ref={helpArea} tabIndex={-1}><PassageHelp focus={help.focus} context={help.context} onClose={closeHelp}/></div>}
  </article>;
}
