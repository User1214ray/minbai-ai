import React, {useEffect, useState} from 'react';

const messages = {
  unverified: '无法核对本次知乎授权。请从这里重新发起，或直接试读。',
  failed: '知乎授权未完成。可以重试，也可以直接试读。',
};

export default function ZhihuAuthorization() {
  const [status, setStatus] = useState(null);
  const [result, setResult] = useState('');

  useEffect(() => {
    const url = new URL(window.location.href);
    const callback = url.searchParams.get('zhihu_auth');
    if (callback !== null) {
      setResult(callback);
      url.searchParams.delete('zhihu_auth');
      window.history.replaceState(window.history.state, '', url);
    }
    const controller = new AbortController();
    fetch('/api/v1/auth/zhihu', {signal:controller.signal})
      .then(response => response.ok ? response.json() : null)
      .then(setStatus)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const message = Object.hasOwn(messages,result) ? messages[result] : '';
  if (!status?.configured && !message) return null;
  return <div className="start-row">
    {status?.configured && <form method="post"
      action={status.connected ? '/auth/zhihu/logout' : '/auth/zhihu/start'}>
      <button type="submit" className="secondary">
        {status.connected ? '退出知乎授权会话' : '使用知乎账号授权'}
      </button>
    </form>}
    {(status?.connected || message) &&
      <small role="status">{message || '知乎账号已授权，本次阅读内容仍由你掌控。'}</small>}
  </div>;
}
