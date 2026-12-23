// minimal CDP client using node's built-in WebSocket
export async function connect(match = t => t.type === 'page' && /snake_arcade/.test(t.url)) {
  const list = await (await fetch('http://localhost:9222/json/list')).json();
  const t = list.find(match);
  if (!t) throw new Error('no snake tab: ' + list.map(x => x.url).join(', '));
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map(); const handlers = new Map();
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { const p = pend.get(d.id); pend.delete(d.id); if (d.error) p.j(new Error(JSON.stringify(d.error))); else p.r(d.result); }
    else if (handlers.has(d.method)) for (const h of handlers.get(d.method)) h(d.params);
  };
  const send = (method, params = {}) => new Promise((r, j) => { const i = ++id; pend.set(i, { r, j }); ws.send(JSON.stringify({ id: i, method, params })); });
  const on = (m, h) => { if (!handlers.has(m)) handlers.set(m, []); handlers.get(m).push(h); };
  const ev = async (expression, opts = {}) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, ...opts });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 2000));
    return r.result.value;
  };
  return { send, on, ev, close: () => ws.close(), target: t };
}
