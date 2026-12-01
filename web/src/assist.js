export const MAX_IMAGE_BYTES = 2_000_000;

export function validateScreenshot(file) {
  if (!file || !/^image\/(png|jpeg)$/.test(file.type)) {
    return {status:'error', message:'请选择 PNG 或 JPEG 截图。'};
  }
  if (file.size > 12 * 1024 * 1024) return {status:'error', message:'图片超过 12 MB，请先缩小或裁剪。'};
  return {status:'ok'};
}

export function fullRect(width, height) {
  return {x:0, y:0, width, height};
}

export function cropRect(start, end, width, height) {
  if (!(width > 0 && height > 0) || !start || !end) return null;
  const clamp = (value, max) => Math.max(0, Math.min(value, max));
  const x = clamp(Math.min(start.x, end.x), width);
  const y = clamp(Math.min(start.y, end.y), height);
  const right = clamp(Math.max(start.x, end.x), width);
  const bottom = clamp(Math.max(start.y, end.y), height);
  if (right - x < 8 || bottom - y < 8) return null;
  return {x, y, width:right - x, height:bottom - y};
}

export function renderCrop(source, rect, {maxEdge = 1280} = {}) {
  const scale = Math.min(1, maxEdge / Math.max(rect.width, rect.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  canvas.getContext('2d').drawImage(source, rect.x, rect.y, rect.width, rect.height,
    0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL('image/jpeg', 0.85);
  if (data.length * 0.75 > MAX_IMAGE_BYTES) data = canvas.toDataURL('image/jpeg', 0.6);
  return data;
}

export async function postJSON(url, body, {fetcher = fetch, signal, timeout = 65000} = {}) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, {once:true});
  try {
    const response = await fetcher(url, {method:'POST', headers:{'Content-Type':'application/json'},
      cache:'no-store', signal:controller.signal, body:JSON.stringify(body)});
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;
    if (response.status === 429) return {status:'error', message:'请求较多，请稍后再试。'};
    return {status:'error', message:data?.message || '服务暂不可用，请稍后重试。'};
  } catch {
    return {status:'error', message:controller.signal.aborted ? '请求已中止或超时。' : '暂时无法连接服务。'};
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
