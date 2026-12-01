import React, {useEffect, useRef, useState} from 'react';

export default function SourcePanel({query}) {
  const [result,setResult] = useState(null);
  const current = useRef(null);
  useEffect(()=>()=>current.current?.abort(),[query]);
  async function search() {
    current.current?.abort();
    const request = new AbortController();
    current.current = request;
    setResult({status:'loading'});
    const timer = setTimeout(()=>request.abort(),12000);
    try {
      const response = await fetch('/api/sources',{method:'POST',headers:{'Content-Type':'application/json'},
        cache:'no-store',body:JSON.stringify({term:query}),signal:request.signal});
      const data = await response.json();
      if (!request.signal.aborted) setResult(data);
    } catch {
      setResult({status:'error',message:'查询中断或超时，请稍后重试。'});
    } finally { clearTimeout(timer); }
  }
  return <section aria-label="知乎参考" className="source-panel">
    <h4>知乎参考</h4><p><small>查询仅发送“{query}”，结果来自知乎原始回答。</small></p>
    <button disabled={result?.status==='loading'} onClick={search}>查找相关回答</button>
    <div role="status">{result?.status==='loading' ? '正在检索知乎…' : result?.message}</div>
    {result?.status === 'ok' && !result.sources?.length &&
      <p className="hint">暂未找到合适的知乎参考，可以继续看上面的解释。</p>}
    {result?.sources?.length>0 && <ul>{result.sources.map(item=><li key={item.url}>
      <a href={item.url} rel="noopener noreferrer" target="_blank">{item.title} ↗</a></li>)}</ul>}
  </section>;
}
