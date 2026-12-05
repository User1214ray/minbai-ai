import React, {useRef, useState} from 'react';
import {parseText, readLocalFile} from './workspace.js';
import {MascotHero} from './Mascot.jsx';
import {samples} from './samples.js';
import ZhihuAuthorization from './ZhihuAuthorization.jsx';

export default function StartPage({onRead, onResume, notice}) {
  const [title,setTitle] = useState('');
  const [text,setText] = useState('');
  const [error,setError] = useState('');
  const fileRef = useRef(null);
  const home = useRef(null);
  function mascotCue(detail) {
    home.current?.querySelector('.hero-canvas')?.dispatchEvent(new CustomEvent('mascot-cue', {detail}));
  }
  const count = Array.from(text).length;

  function submit(event) {
    event.preventDefault();
    const result = parseText(text);
    if (result.status === 'error') {setError(result.message); return;}
    onRead({title:title.trim() || '我的文章',text:result.text,category:'自己导入',isSample:false});
  }
  async function importFile(file) {
    if (!file) return;
    const result = await readLocalFile(file);
    if (result.status === 'error') {setError(result.message); return;}
    setText(result.text);
    setTitle(current => current || file.name.replace(/\.txt$/i,''));
    setError('');
  }
  return <main id="main" tabIndex={-1} className="start" ref={home}>
    <MascotHero/>
    <h1>把难懂的，慢慢读懂。</h1>
    <p className="lead">放入一段文章，我们一起看。</p>
    <form className="start-form" onSubmit={submit} onInput={()=>mascotCue('Listen')} onBlur={()=>mascotCue('Release')}>
      <label className="visually-hidden" htmlFor="start-text">文章内容</label>
      <textarea id="start-text" rows={6} value={text} placeholder="粘贴你想读懂的内容"
        onChange={event=>{setText(event.target.value);setError('');}}/>
      <div className="start-row">
        {onResume && <button type="button" onClick={onResume}>继续上次阅读</button>}
        <button className="primary" type="submit" disabled={!text.trim()}>开始阅读</button>
        <button type="button" className="secondary" onClick={()=>onRead({...samples[0],isSample:true})}>试读一篇示例</button>
        <div className="file-row"><button type="button" onClick={()=>fileRef.current?.click()}>从 .txt 导入</button>
          <small>{count.toLocaleString()} / 20,000 字</small></div>
        <input ref={fileRef} type="file" hidden accept=".txt,text/plain"
          onChange={event=>{importFile(event.target.files?.[0]);event.target.value='';}}/>
      </div>
      <div className="start-meta">
        <label htmlFor="start-title">标题（可选）</label>
        <input id="start-title" value={title} maxLength={120} placeholder="我的文章"
          style={{flex:'1 1 220px',border:'1px solid var(--line)',borderRadius:10,padding:'8px 10px'}}
          onChange={event=>setTitle(event.target.value)}/>
      </div>
      {error && <p role="alert" className="notice">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
    </form>
    <ZhihuAuthorization/>
    <section className="samples" aria-label="示例文章">
      <h2>示例文章（示例内容，非实时 AI 输出）</h2>
      <div className="sample-list">{samples.map(sample=>
        <button key={sample.id} type="button" onClick={()=>onRead({...sample,isSample:true})}>
          {sample.title}</button>)}</div>
    </section>
  </main>;
}
