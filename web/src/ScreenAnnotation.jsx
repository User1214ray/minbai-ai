import React, {useEffect,useRef,useState} from 'react';
import {MAX_IMAGE_BYTES,postJSON} from './assist.js';
import {BRUSH_COLORS,BRUSH_WIDTHS,captureInk,inkBounds,rectangleStroke} from './screenAnnotation.js';
import './screen-annotation.css';

export default function ScreenAnnotation({article,question,onClose,onAnswer,paragraphs=[],initialParagraph,onParagraph}) {
  const dialog = useRef(null);
  const toolbar = useRef(null);
  const pointer = useRef(null);
  const pending = useRef(null);
  const [color,setColor] = useState(BRUSH_COLORS[0][0]);
  const [width,setWidth] = useState(6);
  const [strokes,setStrokes] = useState([]);
  const [draft,setDraft] = useState(null);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [paragraph,setParagraph] = useState(String(initialParagraph || 1));
  const [rectangle,setRectangle] = useState({x:20,y:15,w:55,h:30});
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(()=>{
    const modal = dialog.current;
    const opener = document.activeElement;
    modal.showModal();
    function clearInk() {
      pending.current?.abort();
      pending.current = null;
      pointer.current = null;
      setDraft(null);
      setStrokes([]);
      setBusy(false);
      setNotice('屏幕位置变了，请重新圈画。');
    }
    function hidden() {if (document.hidden) close.current();}
    function stopScroll(event) {if (event.target === modal || !toolbar.current?.contains(event.target)) event.preventDefault();}
    document.addEventListener('visibilitychange',hidden);
    window.addEventListener('resize',clearInk);
    window.addEventListener('scroll',clearInk);
    modal.addEventListener('wheel',stopScroll,{passive:false});
    return ()=>{
      pending.current?.abort();
      document.removeEventListener('visibilitychange',hidden);
      window.removeEventListener('resize',clearInk);
      window.removeEventListener('scroll',clearInk);
      modal.removeEventListener('wheel',stopScroll);
      modal.close();
      opener?.focus({preventScroll:true});
    };
  },[]);

  function visibleBounds() {
    const rect = article.current?.getBoundingClientRect();
    if (!rect) return null;
    const mast = document.querySelector('.mast')?.getBoundingClientRect();
    return {left:Math.max(0,rect.left),top:Math.max(0,rect.top,mast?.bottom || 0),
      right:Math.min(innerWidth,rect.right),bottom:Math.min(innerHeight,rect.bottom,toolbar.current.getBoundingClientRect().top)};
  }
  function point(event,bounds) {
    return {x:Math.min(bounds.right,Math.max(bounds.left,event.clientX)),
      y:Math.min(bounds.bottom,Math.max(bounds.top,event.clientY))};
  }
  function begin(event) {
    if (busy || pointer.current || !event.isPrimary || event.button !== 0) return;
    const bounds = visibleBounds();
    if (!bounds || event.clientX<bounds.left || event.clientX>bounds.right ||
        event.clientY<bounds.top || event.clientY>bounds.bottom) {
      setNotice('请在当前可见的文章上圈画。');
      return;
    }
    const stroke = {color,width,points:[point(event,bounds)]};
    pointer.current = {id:event.pointerId,bounds,stroke};
    event.currentTarget.setPointerCapture(event.pointerId);
    setDraft(stroke);
    setNotice('');
  }
  function move(event) {
    const pen = pointer.current;
    if (!pen || event.pointerId !== pen.id) return;
    const last = pen.stroke.points.at(-1);
    const next = point(event,pen.bounds);
    if (Math.hypot(next.x-last.x,next.y-last.y)<1.5) return;
    pen.stroke = {...pen.stroke,points:[...pen.stroke.points,next]};
    setDraft(pen.stroke);
  }
  function end(event) {
    const pen = pointer.current;
    if (!pen || event.pointerId !== pen.id) return;
    pointer.current = null;
    setDraft(null);
    if (event.type === 'pointerup') setStrokes(current=>[...current,pen.stroke]);
  }

  async function confirm() {
    const target = article.current;
    const visible = visibleBounds();
    if (!target || !visible || !strokes.length || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    setNotice('');
    try {
      const image = await captureInk(target,visible,strokes);
      if (request.signal.aborted) return;
      if (!image || image.split(',')[1]?.length*.75 > MAX_IMAGE_BYTES) {
        setNotice('无法生成这片区域，请缩小圈画范围再试。');
        return;
      }
      const result = await postJSON('/api/v1/screen/interpret',
        {image,question:Array.from(question).slice(0,200).join('')},{signal:request.signal});
      if (request.signal.aborted) return;
      if (result.status === 'ok') onAnswer(result);
      else setNotice(result.message);
    } catch {
      if (!request.signal.aborted) setNotice('暂时无法截取标注区域，请重试。');
    } finally {
      if (!request.signal.aborted) {pending.current=null;setBusy(false);}
    }
  }

  const marks = draft ? [...strokes,draft] : strokes;
  const bounds = marks.length && toolbar.current ? visibleBounds() : null;
  const uploadRegion = bounds ? inkBounds(marks,bounds) : null;
  const preview = paragraphs[Number(paragraph)-1];
  return <dialog ref={dialog} className="screen-annotation" aria-labelledby="screen-annotation-title"
    onCancel={event=>{event.preventDefault();onClose();}}>
    <svg className="annotation-ink" aria-label="文章标注画布" role="img"
      onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      {uploadRegion && <rect className="annotation-upload-boundary" x={uploadRegion.left} y={uploadRegion.top}
        width={uploadRegion.width} height={uploadRegion.height}/>}
      {marks.map(({color:ink,width:size,points},index)=>
        points.length === 1
          ? <circle key={index} cx={points[0].x} cy={points[0].y} r={size/2} fill={ink}/>
          : <polyline key={index} points={points.map(({x,y})=>x+','+y).join(' ')} fill="none"
              stroke={ink} strokeWidth={size} strokeLinecap="round" strokeLinejoin="round"/>)}
    </svg>
    <section className="annotation-tools" ref={toolbar}>
      <div className="annotation-heading">
        <h2 id="screen-annotation-title">圈出想了解的地方</h2>
        <button type="button" onClick={onClose}>取消</button>
      </div>
      <p>确认后只发送虚线框内的截图和问题。</p>
      {onParagraph && paragraphs.length>0 && <details className="annotation-alternative">
        <summary>不用画笔，选择段落</summary>
        <label>段落编号 <input type="number" min="1" max={paragraphs.length} step="1"
          value={paragraph} disabled={busy} onChange={event=>setParagraph(event.target.value)}/></label>
        <p aria-live="polite">{preview ? Array.from(preview).slice(0,70).join('') : '请输入有效的段落编号。'}</p>
        <button type="button" disabled={!preview || busy} onClick={()=>onParagraph(Number(paragraph))}>
          解释所选段落
        </button>
      </details>}
      <details className="annotation-alternative">
        <summary>不用拖动，设置矩形选区</summary>
        <div className="annotation-sliders">
          {[['x','左侧位置'],['y','顶部位置'],['w','选区宽度'],['h','选区高度']].map(([key,label])=>
            <label key={key}>{label}<input type="range" min={key==='x' || key==='y' ? 0 : 10}
              max="100" step="5" value={rectangle[key]} disabled={busy} aria-valuetext={rectangle[key]+'%'}
              onChange={event=>setRectangle({...rectangle,[key]:Number(event.target.value)})}/></label>
          )}
        </div>
        <button type="button" disabled={busy} onClick={()=>{
          const visible = visibleBounds();
          const mark = visible && rectangleStroke(visible,rectangle,color,width);
          if (mark) {setStrokes(old=>[...old,mark]);setNotice('矩形已标出。');}
          else setNotice('屏幕上没有足够的可见区域，可以选择段落。');
        }}>添加矩形选区</button>
      </details>
      <div className="annotation-controls">
        <div className="annotation-colors" role="group" aria-label="画笔颜色">
          {BRUSH_COLORS.map(([value,label])=><button key={value} type="button" aria-label={label}
            aria-pressed={color===value} disabled={busy} onClick={()=>setColor(value)}>
            <span style={{background:value}} aria-hidden="true"/>
          </button>)}
        </div>
        <label>粗细 <select value={width} disabled={busy} onChange={event=>setWidth(Number(event.target.value))}>
          {BRUSH_WIDTHS.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <button type="button" disabled={!strokes.length || busy} onClick={()=>setStrokes(old=>old.slice(0,-1))}>撤销</button>
        <button type="button" className="primary" disabled={!strokes.length || busy || !!draft} onClick={confirm}>
          {busy ? '正在分析…' : '确认并解释'}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </section>
  </dialog>;
}
