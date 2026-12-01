/**
 * 服务端能力自检的轻量缓存：整页只请求一次，多处复用同一份结果。
 * 拿不到就返回 null，调用方一律按「未确认」处理，不做乐观假设。
 */
let pending = null;

export function loadCapabilities() {
  if (pending) return pending;
  pending = fetch('/api/v1/capabilities', {cache: 'no-store'})
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
    .then(data => {
      if (!data) pending = null;
      return data;
    });
  return pending;
}
