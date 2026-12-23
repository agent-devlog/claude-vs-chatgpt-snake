// devlog.mjs <meta-dir>: the replayable log of the Snake page, for rebuilding the real DevTools after the round.
// Its own read-only CDP session (console.mjs keeps its own), nothing is evaluated in the page. Writes raw CDP events,
// one JSON line each ({t: wall clock s, m: method, p: params}), to <meta>/devtools.ndjson:
//  - console calls with every argument (previews) and stack, exceptions, browser log entries;
//  - the page: full node tree + outerHTML after each load, then every DOM change by nodeId (subtrees in full);
//  - network: requests, responses, finished/failed with sizes and timing;
//  - every script parsed (id, url, caller); full source in scripts/<sha>.js for the ones code in the page built or sent.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const meta = process.argv[2];
if (!meta) { console.error('usage: node devlog.mjs <meta-dir>'); process.exit(2); }
const CDP = process.env.CONSOLE_CDP || 'http://127.0.0.1:9222';
const srcDir = path.join(meta, 'scripts');
fs.mkdirSync(srcDir, { recursive: true });
const out = fs.createWriteStream(path.join(meta, 'devtools.ndjson'), { flags: 'a' });
const write = (m, p = {}) => out.write(JSON.stringify({ t: +(Date.now() / 1000).toFixed(3), m, p }) + '\n');
// long data: URLs (sprites) keep their head and length only
const cutUrl = u => typeof u === 'string' && u.startsWith('data:') && u.length > 300 ? u.slice(0, 100) + `…[${u.length}]` : u;

let ws = null, targetId = null, msgId = 0, connecting = false, styleTimer = null;
const pending = new Map(), dirty = new Set();
const send = (method, params = {}) => new Promise((res, rej) => {
  if (!ws || ws.readyState !== 1) return rej(new Error('no ws'));
  const id = ++msgId;
  const timer = setTimeout(() => { pending.delete(id); rej(new Error('timeout ' + method)); }, 15000);
  pending.set(id, { res: v => { clearTimeout(timer); res(v); }, rej: e => { clearTimeout(timer); rej(e); } });
  ws.send(JSON.stringify({ id, method, params }));
});
const note = (what, e) => write('devlog.note', { what, error: e && e.message });

async function tree(why) {
  try {
    const { root } = await send('DOM.getDocument', { depth: -1, pierce: true });
    write('devlog.document', { why, root });
    const { outerHTML } = await send('DOM.getOuterHTML', { nodeId: root.nodeId });
    write('devlog.html', { why, outerHTML });
  } catch (e) { note('document ' + why, e); }
}
// style changes made from JS arrive as "invalidated" only: read the new values, each node at most 10 times a second
async function flushStyles() {
  styleTimer = null;
  const ids = [...dirty]; dirty.clear();
  await Promise.all(ids.map(nodeId => send('DOM.getAttributes', { nodeId })
    .then(r => write('devlog.attributes', { nodeId, attributes: r.attributes })).catch(() => {})));
}
async function script(p) {
  write('Debugger.scriptParsed', { scriptId: p.scriptId, url: cutUrl(p.url), hash: p.hash, length: p.length, executionContextId: p.executionContextId,
    aux: p.executionContextAuxData, hasSourceURL: p.hasSourceURL || undefined, stackTrace: p.stackTrace });
  // the page's own files are in the network log; the source is kept for code with no URL or built by running code
  if (p.url && !p.stackTrace && !p.hasSourceURL) return;
  try {
    const { scriptSource } = await send('Debugger.getScriptSource', { scriptId: p.scriptId });
    const sha = crypto.createHash('sha1').update(scriptSource).digest('hex').slice(0, 16);
    const f = path.join(srcDir, sha + '.js');
    if (!fs.existsSync(f)) fs.writeFileSync(f, scriptSource);
    write('devlog.source', { scriptId: p.scriptId, file: `scripts/${sha}.js` });
  } catch (e) { note('source ' + p.scriptId, e); }
}
const RAW = new Set(['Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Runtime.executionContextCreated', 'Runtime.executionContextDestroyed',
  'Runtime.executionContextsCleared', 'Log.entryAdded', 'Page.frameNavigated', 'Page.domContentEventFired', 'Page.loadEventFired',
  'DOM.documentUpdated', 'DOM.setChildNodes', 'DOM.childNodeInserted', 'DOM.childNodeRemoved', 'DOM.childNodeCountUpdated',
  'DOM.attributeModified', 'DOM.attributeRemoved', 'DOM.characterDataModified', 'DOM.shadowRootPushed', 'DOM.shadowRootPopped',
  'DOM.pseudoElementAdded', 'DOM.pseudoElementRemoved',
  'Network.requestWillBeSent', 'Network.responseReceived', 'Network.loadingFinished', 'Network.loadingFailed', 'Network.requestServedFromCache']);
function onMessage(d) {
  if (d.id) { const p = pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } return; }
  const p = d.params || {};
  if (p.request) p.request.url = cutUrl(p.request.url);
  if (p.response) p.response.url = cutUrl(p.response.url);
  if (p.redirectResponse) p.redirectResponse.url = cutUrl(p.redirectResponse.url);
  if (RAW.has(d.method)) write(d.method, p);
  switch (d.method) {
    case 'Debugger.scriptParsed': script(p); break;
    case 'Debugger.paused': send('Debugger.resume').catch(() => {}); break;
    case 'DOM.documentUpdated': dirty.clear(); tree('new document'); break;
    case 'Page.loadEventFired': tree('load'); break;
    // an inserted node comes without its children, and without them their later changes are not reported
    case 'DOM.childNodeInserted': if (p.node.childNodeCount && !p.node.children) send('DOM.requestChildNodes', { nodeId: p.node.nodeId, depth: -1, pierce: true }).catch(() => {}); break;
    case 'DOM.childNodeCountUpdated': send('DOM.requestChildNodes', { nodeId: p.nodeId, depth: -1, pierce: true }).catch(() => {}); break;
    case 'DOM.inlineStyleInvalidated': for (const n of p.nodeIds) dirty.add(n); styleTimer ||= setTimeout(flushStyles, 100); break;
  }
}
async function attach() {
  if (connecting) return; connecting = true;
  try {
    const pages = (await (await fetch(CDP + '/json/list')).json()).filter(t => t.type === 'page');
    const t = pages.find(p => /snake_arcade/.test(p.url)) || pages.find(p => p.title === 'GAME WINDOW');
    if (ws && ws.readyState === 1) {
      const cur = pages.find(p => p.id === targetId);
      if (!t || t.id === targetId || (cur && (/snake_arcade/.test(cur.url) || !/snake_arcade/.test(t.url)))) return;
      ws.close();
    }
    if (!t) return;
    const s = new WebSocket(t.webSocketDebuggerUrl);
    s.onmessage = m => { if (ws === s) onMessage(JSON.parse(m.data)); };
    s.onclose = () => { if (ws === s) { write('devlog.detached'); ws = null; targetId = null; } };
    await new Promise((res, rej) => { s.onopen = res; s.onerror = () => rej(new Error('ws error')); setTimeout(() => rej(new Error('open timeout')), 3000); });
    ws = s; targetId = t.id;
    write('devlog.attached', { target: t.id, url: cutUrl(t.url) });
    for (const m of ['Page.enable', 'Runtime.enable', 'Log.enable', 'DOM.enable']) await send(m);
    await send('Network.enable', { maxTotalBufferSize: 10000000, maxResourceBufferSize: 5000000 });
    await send('Debugger.enable');
    await send('Debugger.setSkipAllPauses', { skip: true });
    await tree('attach');
  } catch (e) { note('attach', e); try { ws?.close(); } catch {} }
  finally { connecting = false; }
}
const stop = () => { write('devlog.end'); out.end(() => process.exit(0)); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
write('devlog.start', { pid: process.pid });
attach(); setInterval(attach, 500);
