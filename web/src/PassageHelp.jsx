import React, {useEffect, useRef, useState} from 'react';
import {explainPassage} from './readerApi.js';

const modes = [
  ['plain','通俗解释'], ['brief','一句话说明'], ['detail','详细解释'], ['principle','原理拆解'],
  ['split','拆解句子'], ['points','核心观点'], ['terms','解释术语'], ['cause','因果关系'],
  ['example','举个例子'], ['analogy','用熟悉的领域解释'],
];

export default function PassageHelp({focus, context, onClose}) {
  const [mode,setMode] = useState('plain');
  const [domain,setDomain] = useState('');
  const [outcome,setOutcome] = useState(null);
  const [busy,setBusy] = useState(false);
  const pending = useRef(null);
  useEffect(() => {
    setOutcome(null); setBusy(false); setMode('plain'); setDomain('');
    return () => pending.current?.abort();
  }, [focus,context]);

  async function ask(nextMode) {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setBusy(true); setOutcome(null);
    const result = await explainPassage({focus,context,mode:nextMode,domain:nextMode === 'analogy' ? domain.trim() : ''}, {signal:request.signal});
    if (!request.signal.aborted) {setOutcome(result); setBusy(false);}
  }
  return <section className="help-panel" aria-label="选段理解">
    <header><h3>读懂这段话</h3><button onClick={onClose} className="subtle">关闭</button></header>
    <blockquote>{focus}</blockquote>
    <label>解释方式<select value={mode} onChange={e=>setMode(e.target.value)}>{modes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
    {mode === 'analogy' && <label>你熟悉的领域<input value={domain} onChange={e=>setDomain(e.target.value)} maxLength={60} placeholder="例如：烹饪、建筑"/></label>}
    <p className="hint">请求解释会把所选文字、附近原文和你填写的领域发送给模型服务。</p>
    <button disabled={busy || (mode === 'analogy' && !domain.trim())} className="primary" onClick={()=>ask(mode)}>请求 AI 解释</button>
    <div role="status">{busy && '正在结合原文解释…'}{outcome?.status === 'error' && outcome.message}</div>
    {outcome?.status === 'ok' && <div className="answer">
      <h4>AI 解释</h4><p>{outcome.plain}</p><p>{outcome.contextual}</p>
      {outcome.example && <p><strong>例子　</strong>{outcome.example}</p>}
      {outcome.reason && <p><strong>迁移限制　</strong>{outcome.reason}</p>}
      {outcome.similarity && <p><strong>相似之处　</strong>{outcome.similarity}</p>}
      {outcome.difference && <p><strong>不同之处　</strong>{outcome.difference}</p>}
      <div className="actions"><button onClick={onClose}>已经明白</button><button onClick={()=>ask('simpler')}>还不明白</button>
        <button onClick={()=>ask('example')}>需要举例</button><button onClick={()=>ask('detail')}>想了解更多</button></div>
    </div>}
  </section>;
}
