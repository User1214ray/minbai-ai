export async function explainPassage({focus, context, mode = 'plain', domain = '', question,history,voiceDialect,query},
  {fetcher = fetch, signal} = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, query ? 75000 : 35000);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, {once:true});
  try {
    const response = await fetcher(query ? '/api/grounded-explain' : '/api/explain', {
      method:'POST', headers:{'Content-Type':'application/json'}, cache:'no-store',
      signal:controller.signal, body:JSON.stringify(query ? {focus,context,mode,query} : {focus,context,mode,domain,question,history,voiceDialect}),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'ok') return data;
    if (response.status === 429) return {status:'error', message:'请求较多，请稍后再试。'};
    return {status:'error', message:data?.message || '在线解释暂不可用，您仍可阅读原文。'};
  } catch {
    return {status:'error', message:controller.signal.aborted ? '在线解释已中止或超时。' : '暂时无法连接解释服务。'};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
