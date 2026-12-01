import React, {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import ArticleReader from './ArticleReader.jsx';
import AssistPanel from './AssistPanel.jsx';
import Editor from './Editor.jsx';
import Modal from './Modal.jsx';
import {samples} from './samples.js';
import {makeOutline, readAloud} from './workspace.js';
import './studio.css';

function Studio() {
  const [article,setArticle] = useState(samples[0]);
  const [edition,setEdition] = useState(0);
  const [modal,setModal] = useState('');
  const [font,setFont] = useState(19);
  const [roomy,setRoomy] = useState(false);
  const [contrast,setContrast] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const [notice,setNotice] = useState('');
  const [selection,setSelection] = useState(null);
  const speaker = useRef(null);
  const outline = article ? makeOutline(article.text) : [];
  useEffect(()=>()=>speaker.current?.stop(),[]);
  function stop() {
    speaker.current?.stop();
    speaker.current = null;
    setSpeaking(false);
  }
  function openArticle(next) {
    stop(); setArticle(next); setEdition(n=>n+1); setNotice(''); setModal(''); setSelection(null);
    window.getSelection()?.removeAllRanges();
  }
  function speak() {
    if (speaking) {stop();return;}
    setNotice('');
    const result = readAloud(article.text,{onEnd:message=>{setSpeaking(false);setNotice(message || '');}});
    if (result.status === 'error') {setNotice(result.message);return;}
    speaker.current = result; setSpeaking(true);
  }
  function clear() {
    openArticle(null); setFont(19); setRoomy(false); setContrast(false); setNotice('本次阅读内容和设置已清空。');
  }
  return <div className={'studio' + (contrast ? ' high-contrast' : '')} style={{'--reader-font-size':font+'px','--reader-line-height':roomy ? 2.35 : 1.95}}>
    <a className="skip" href="#reading">跳到原文</a>
    <header className="mast"><div className="mast-inner">
      <div className="brand"><span className="book-mark" aria-hidden="true"/><strong>明白 <span>AI</span></strong></div>
      <span className="mast-divider" aria-hidden="true"/><span className="mast-name">阅读工作台</span>
      <button className="privacy" onClick={()=>setModal('privacy')}>隐私与数据</button>
    </div></header>
    <main className="desk">
      <div className="desk-title"><div><h1>阅读工作台</h1><p>读原文，点开带下划线的概念，或选一段话慢慢理解。</p></div>
        <button className="primary import" onClick={()=>setModal('new')}><span aria-hidden="true">＋</span> 导入文章</button></div>
      <div className="desk-grid">
        <aside className="library" aria-label="示例书架"><h2>示例书架</h2>
          <div className="sample-list">{samples.map((sample,i)=><button key={sample.id} aria-pressed={article?.id===sample.id}
            onClick={()=>openArticle(sample)}><span aria-hidden="true" className={'spine spine-'+i}/><span><small>{sample.category}</small><b>{sample.title}</b></span></button>)}</div>
          <div className="display-settings"><h2>阅读设置</h2>
            <div className="font-row"><span>字号</span><button aria-label="减小字号" disabled={font<=16} onClick={()=>setFont(n=>n-1)}>A−</button><output>{font}</output><button aria-label="增大字号" disabled={font>=26} onClick={()=>setFont(n=>n+1)}>A+</button></div>
            <label><input type="checkbox" checked={roomy} onChange={e=>setRoomy(e.target.checked)}/>宽行距</label>
            <label><input type="checkbox" checked={contrast} onChange={e=>setContrast(e.target.checked)}/>高对比度</label>
          </div>
        </aside>
        <section className="paper" id="reading" tabIndex={-1} aria-label="阅读区">
          {article ? <><div className="paper-meta"><span className="category">{article.category}</span>
            <span>{article.id ? '编辑示例' : '本地原文'} · {outline.length} 段</span>
            <button className="subtle speak" onClick={speak}>{speaking ? '停止朗读' : '朗读原文'}</button></div>
            <ArticleReader key={edition} title={article.title} text={article.text} onEdit={()=>setModal('edit')} onSelection={setSelection}/>
            {outline.length>0 && <details className="outline"><summary>文章结构图 · {outline.length} 段</summary>
              <div className="tree-root">{article.title}</div>
              <ol>{outline.map((line,i)=><li key={i}><a href={'#paragraph-'+(i+1)}><small>第 {i+1} 段</small>{line}</a></li>)}</ol></details>}
          </> : <div className="empty"><h2>打开一篇文章</h2><p>粘贴自己的原文，或从示例书架选择一篇。</p><button onClick={()=>setModal('new')}>放入原文</button></div>}
          <p role="status" className="notice">{notice}</p>
        </section>
      </div>
      <AssistPanel key={edition} selection={selection}/>
    </main>
    {modal && <Modal title={{new:'导入文章',edit:'编辑原文',privacy:'隐私与数据'}[modal]} onClose={()=>setModal('')}>
      {modal==='privacy' ? <div className="privacy-body"><p>文章、阅读设置和解释仅保留在当前页面。刷新或清空后即可移除。</p>
        <p>请求 AI 解释会发送选中文字和附近原文。选择“发送原文识别概念”会把整篇文章发送到配置的模型服务。查询知乎仅发送卡片上展示的检索词；服务端短期缓存公开检索结果。</p>
        <p>文件在本机读取。朗读仅使用设备上可用的本地语音。语音指令由浏览器识别，可能使用浏览器厂商的云端服务；截图只有点击“确认并请求解释”后才会发送圈选区域，页面隐藏或“全部停止”会释放麦克风、截图和朗读。</p><button onClick={clear}>清空本次阅读数据</button></div>
      : <Editor article={modal==='edit' ? article : null} onRead={openArticle} onClose={()=>setModal('')}/>}
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')).render(<Studio/>);
