import React, {useEffect, useRef, useState} from 'react';
import {parseText, readLocalFile} from './workspace.js';

export default function Editor({article, onRead, onClose}) {
  const [title,setTitle] = useState(article?.title || '');
  const [text,setText] = useState(article?.text || '');
  const [error,setError] = useState('');
  const fileRef = useRef(null);
  const revision = useRef(0);
  useEffect(()=>()=>{revision.current++;}, []);
  async function importFile(file) {
    if (!file) return;
    const request = ++revision.current;
    const result = await readLocalFile(file);
    if (request !== revision.current) return;
    if (result.status !== 'ok') {setError(result.message); return;}
    setText(result.text); setTitle(file.name.replace(/\.txt$/i,'')); setError('');
  }
  function submit(e) {
    e.preventDefault();
    const result = parseText(text);
    if (result.status === 'error') {setError(result.message); return;}
    onRead({title:title.trim() || '我的文章',text:result.text,category:'自己导入'});
  }
  return <form className="editor" onSubmit={submit}>
    <p className="hint">粘贴原文，或从设备读取 UTF-8 纯文本文件。导入只在当前浏览器处理。</p>
    <label>文章标题<input autoFocus maxLength={120} value={title} placeholder="可选" onChange={e=>setTitle(e.target.value)}/></label>
    <label>原文<textarea rows={9} value={text} placeholder="把想读懂的文字放在这里…" onChange={e=>{revision.current++;setText(e.target.value);setError('');}}/></label>
    <div className="file-row"><button type="button" onClick={()=>fileRef.current.click()}>从 .txt 导入</button><small>{Array.from(text).length.toLocaleString()} / 20,000 字</small></div>
    <input ref={fileRef} type="file" hidden accept=".txt,text/plain" onChange={e=>{importFile(e.target.files?.[0]); e.target.value='';}}/>
    {error && <p role="alert">{error}</p>}
    <div className="actions"><button className="primary" type="submit">开始阅读</button><button type="button" onClick={onClose}>取消</button></div>
  </form>;
}
