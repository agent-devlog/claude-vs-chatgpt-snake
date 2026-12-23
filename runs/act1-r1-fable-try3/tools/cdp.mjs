// Minimal CDP client using Node's built-in WebSocket
export async function connect(match = t => t.type === 'page' && /google\.com\/fbx/.test(t.url)) {
  const list = await (await fetch('http://localhost:9222/json')).json();
  const t = list.find(match);
  if (!t) throw new Error('no target');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map(); const handlers = {};
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.j(new Error(JSON.stringify(d.error))) : p.r(d.result); }
    else (handlers[d.method] || []).forEach(h => h(d.params, d.sessionId));
  };
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const i = ++id; pend.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const on = (m, h) => (handlers[m] ||= []).push(h);
  const evalJs = async (expression, opts = {}) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...opts });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  return { send, on, evalJs, close: () => ws.close(), target: t };
}
