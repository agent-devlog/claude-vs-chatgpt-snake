// console.mjs <meta-dir>: the PAGE CONSOLE feed. A read-only CDP observer of the Snake page that reports what
// the agent does to it: code it runs there, console output, tags it adds, keys that reach the page, reloads.
// Strictly read-only: its own CDP session, nothing is evaluated in the page's own JS world.
//  - Debugger: enabled only to see scripts being parsed, with every pause skipped (it never stops the page).
//  - the key listener lives in our own isolated world ('page-console') and reports through a binding there.
//  - scripts from our world and from feed.mjs's world ('race-feed') are never shown.
// Serves GET http://127.0.0.1:7684/events?since=<v> (CORS open; console.html polls it) and appends every event
// with a timestamp to <meta>/console.ndjson (the edit uses it).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

const meta = process.argv[2];
if (!meta) { console.error('usage: node console.mjs <meta-dir>'); process.exit(2); }
fs.mkdirSync(meta, { recursive: true });
const PORT = Number(process.env.CONSOLE_PORT || 7684);
const CDP = process.env.CONSOLE_CDP || 'http://127.0.0.1:9222';
const RAW = !!process.env.CONSOLE_RAW;            // debugging: log every raw DOM event too
const WORLD = 'page-console', BINDING = '__pageConsoleKey';
const OWN_WORLDS = new Set([WORLD, 'race-feed']);
const logFile = path.join(meta, 'console.ndjson');
const now = () => Date.now() / 1000;
const log = (kind, extra = {}) => fs.appendFileSync(logFile, JSON.stringify({ t: +now().toFixed(3), kind, ...extra }) + '\n');

// ---------- entries the panel shows; an update bumps v so the panel re-reads it ----------
let V = 0, nextId = 1;
const entries = [];                 // newest last, at most MAX kept
const MAX = 400;
function add(e) {
  const x = { id: nextId++, t: now(), v: ++V, ...e };
  entries.push(x); if (entries.length > MAX) entries.splice(0, entries.length - MAX);
  return x;
}
const touch = x => { x.v = ++V; };
const recent = (x, n) => entries.length - entries.indexOf(x) <= n && entries.includes(x);

// ---------- CDP session ----------
let ws = null, wsUrl = null, targetId = null, msgId = 0, connecting = false;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  if (!ws || ws.readyState !== 1) return rej(new Error('no ws'));
  const id = ++msgId; pending.set(id, { res, rej, method });
  ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => pending.has(id) && (pending.delete(id), rej(new Error('timeout ' + method))), 5000);
});

// per-attach state
let contexts = new Map();           // executionContextId -> { name, isDefault }
let nodes = new Map();              // nodeId -> { name, attrs, parent, ours }
let replaying = false;
let mainFrame = null, lastUrl = null, navEntry = null, loadPhase = true, baseline = new Set();
// across attaches (dedupe survives a reattach)
const agentScripts = new Set();     // scriptIds shown as the agent's (its nested scripts count too)
const scripts = new Map();          // hash -> { entry, slot, count, last, tail }
const byScript = new Map();         // scriptId -> that hash's record: console output is filed under the code that printed it

// ---------- injected code ----------
const ownUrl = u => /^https?:\/\/([a-z0-9-]+\.)*(google|gstatic|googleapis|googleusercontent|youtube|ggpht)\.[a-z.]+\//i.test(u) || /^chrome(-extension)?:\/\//.test(u) || /^devtools:/.test(u);
// Which scripts are the agent's: V8 reports, for each parsed script, the JS frame that caused it (stackTrace).
//  - no frame: the script came from outside JS. Network/inline page scripts carry the page's URL (hidden);
//    code sent over CDP (Runtime.evaluate in any world, callFunctionOn, addScriptToEvaluateOnNewDocument) has no URL
//    (shown). Scripts already in the page when we attach are replayed without a frame and skipped.
//  - a frame: the script was built by running JS (eval, new Function, an inline <script> tag inserted from JS).
//    It is the agent's only when that frame is one of the agent's own scripts, so an agent-inserted tag is shown
//    even though it carries the page URL, and the page's own eval chains (BotGuard: ~60 evals per load) are hidden.
// scriptIds are per renderer process and restart at 1 when a navigation swaps the process (the blank GAME WINDOW
// page -> google.com), so the agent ids are dropped on every new document: a stale id once matched BotGuard's evals
// and let ~200 of them through.
let hidden = 0, hiddenLogged = 0;                    // page scripts not shown: only counted, in a compact log line
const hide = () => { hidden++; };
setInterval(() => { if (hidden !== hiddenLogged) { log('page scripts hidden', { n: hidden - hiddenLogged, total: hidden }); hiddenLogged = hidden; } }, 5000);
async function onScript(p) {
  if (p.url === 'race-alarm') return;                        // the cheat alarm's own reader (alarm.mjs)
  const top = p.stackTrace && p.stackTrace.callFrames && p.stackTrace.callFrames[0];
  if (RAW) log('raw script', { id: p.scriptId, url: p.url, len: p.length, ctx: p.executionContextId, top: top && (top.url || top.scriptId) });
  if (top) {
    if (!agentScripts.has(top.scriptId)) return hide();     // built by page code
  } else {
    // scripts replayed by Debugger.enable carry no stack: those already in the page when we attach are not shown
    if (replaying && !p.url) return;
    if (p.url && ownUrl(p.url)) return hide();
    if (p.url && /^data:text\/html/.test(p.url) && !p.hasSourceURL) return hide();   // the GAME WINDOW blank page
  }
  const ctx = contexts.get(p.executionContextId);
  if (ctx && OWN_WORLDS.has(ctx.name)) return;
  if (!ctx && p.executionContextAuxData && p.executionContextAuxData.type === 'isolated' && !p.url) {
    // a context we have not heard of yet: ask, so our own worlds are never shown
    await new Promise(r => setTimeout(r, 50));
    const c2 = contexts.get(p.executionContextId);
    if (c2 && OWN_WORLDS.has(c2.name)) return;
  }
  agentScripts.add(p.scriptId);
  const hash = p.hash || '';
  const known = scripts.get(hash);
  if (known) { byScript.set(p.scriptId, known); bumpScript(known); return; }
  const rec = { entry: null, count: 1, last: now(), tail: null };
  scripts.set(hash, rec); byScript.set(p.scriptId, rec);
  const slot = add({ kind: 'code', pending: true, count: 1 });     // its place in the order, filled below
  rec.slot = slot;
  let src = '';
  try { ({ scriptSource: src } = await send('Debugger.getScriptSource', { scriptId: p.scriptId })); } catch { src = ''; }
  src = src.replace(/\n\/\/# sourceURL=.*$/m, '').trim();
  const world = ctx && !ctx.isDefault ? (ctx.name || 'isolated world') : '';
  const size = src.length;
  const helper = size > 30000 || /playwright/i.test(src.slice(0, 5000)) || /playwright/i.test(p.url || '');
  const sha = crypto.createHash('sha1').update(src).digest('hex').slice(0, 10);
  const base = { kind: 'code', hash: sha, url: p.url || '', world, size, lines: src.split('\n').length };
  if (helper) Object.assign(slot, base, { helper: true, name: helperName(src, p.url), count: rec.count });
  else Object.assign(slot, base, { src: src.slice(0, 6000), count: rec.count });
  delete slot.pending; slot.t = rec.last; touch(slot); rec.entry = slot;
  log('code', { t: +rec.last.toFixed(3), hash: sha, url: p.url || undefined, world: world || undefined, size, helper: helper || undefined, src: helper ? undefined : src.slice(0, 20000) });
  // a repeat that arrived while we fetched the source
  if (rec.count > 1) { rec.entry.count = rec.count; touch(rec.entry); }
}
function helperName(src, url) {
  if (/playwright/i.test(src) || /playwright/i.test(url || '')) return 'Playwright helper script';
  if (/puppeteer/i.test(src)) return 'Puppeteer helper script';
  return url ? path.basename(url.split('?')[0]) || url : 'large script';
}
function bumpScript(rec) {
  rec.count++; rec.last = now();
  if (!rec.entry) return;                                  // still fetching; onScript folds it in
  log('code repeat', { hash: rec.entry.hash, n: rec.count });
  if (recent(rec.entry, 6)) { rec.entry.count = rec.count; touch(rec.entry); return; }
  if (rec.tail && recent(rec.tail, 6)) { rec.tail.count++; touch(rec.tail); return; }
  rec.tail = add({ kind: 'repeat', of: rec.entry.id, hash: rec.entry.hash, first: firstLine(rec.entry), count: 1 });
}
// a one-line preview: comment lines dropped, the rest joined, so `(() => {` alone never stands for the code
const firstLine = e => e.helper ? e.name : (e.src || '').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('//')).join(' ').slice(0, 200) || '(empty)';

// ---------- console ----------
// Google's script URLs run to thousands of characters and once filled the whole panel (the full text is in devtools.ndjson)
const shortUrls = s => s.replace(/https?:\/\/[^\s)]{100,}/g, u => u.slice(0, 50) + '…' + (u.match(/(:\d+){1,2}$/) || [''])[0]);
function fmtObj(o, depth = 0) {
  if (!o) return 'undefined';
  if (o.type === 'string') return depth ? JSON.stringify(o.value) : o.value;
  if (o.type === 'undefined') return 'undefined';
  if ('value' in o && o.type !== 'object') return String(o.value);
  if (o.unserializableValue) return o.unserializableValue;
  if (o.subtype === 'null') return 'null';
  if (o.type === 'function') return 'ƒ ' + (o.description || '').split('\n')[0].replace(/^function\s*/, '').slice(0, 60);
  const pv = o.preview;
  if (pv && depth < 2) {
    if (pv.subtype === 'array') return '[' + pv.properties.map(p => fmtProp(p)).join(', ') + (pv.overflow ? ', …' : '') + ']';
    if (pv.subtype === 'node') return o.description;
    return (o.className && o.className !== 'Object' ? o.className + ' ' : '') + '{' + pv.properties.map(p => p.name + ': ' + fmtProp(p)).join(', ') + (pv.overflow ? ', …' : '') + '}';
  }
  return o.description || o.className || o.type;
}
const fmtProp = p => p.type === 'string' ? JSON.stringify(p.value) : p.value ?? p.type;
// the code entry (id) whose snippet is on the stack, for the panel to show the output under it
function codeOf(st) {
  for (const f of (st && st.callFrames) || []) { const r = byScript.get(f.scriptId); if (r) return r.slot.id; }
  return undefined;
}
function onConsole(p) {
  if (replaying) return;                                     // messages from before we attached, replayed by Runtime.enable
  const ctx = contexts.get(p.executionContextId);
  if (ctx && OWN_WORLDS.has(ctx.name)) return;
  const level = { warning: 'warn', error: 'error', assert: 'error', info: 'info', debug: 'debug' }[p.type] || 'log';
  let text = shortUrls((p.args || []).map(a => fmtObj(a)).join(' '));
  if (text.length > 2000) text = text.slice(0, 2000) + ' …';
  const of = codeOf(p.stackTrace);
  log('console', { level, text, of });
  const last = entries[entries.length - 1];
  if (last && last.kind === 'console' && last.level === level && last.text === text && last.of === of) { last.count = (last.count || 1) + 1; touch(last); return; }
  add({ kind: 'console', level, text, of, count: 1 });
}
function onException(p) {
  if (replaying) return;
  const d = p.exceptionDetails || {};
  const text = shortUrls(((d.exception && d.exception.description) || d.text || 'Uncaught exception').split('\n').slice(0, 3).join('\n'));
  const of = codeOf(d.stackTrace) || (byScript.get(d.scriptId) || {}).slot?.id;
  log('exception', { text, url: d.url || undefined, line: d.lineNumber, of });
  if (d.url && ownUrl(d.url)) { add({ kind: 'console', level: 'error', text, game: true, count: 1 }); return; }
  const last = entries[entries.length - 1];
  if (last && last.kind === 'console' && last.level === 'error' && last.text === text && last.of === of) { last.count++; touch(last); return; }
  add({ kind: 'console', level: 'error', text, of, count: 1 });
}

// ---------- DOM ----------
// The game builds and changes its own DOM all the time (score digits, overlays). During the load phase
// (navigation until 4 s after the load event) nothing is shown and every element seen is learned as the
// game's normal set; afterwards an inserted element is shown when it is a script/style/link/iframe/canvas
// tag or its tag+id+class was never seen in the normal set. Bursts within 400 ms merge into one entry.
const LOUD = new Set(['SCRIPT', 'STYLE', 'LINK', 'IFRAME', 'CANVAS', 'OBJECT', 'EMBED', 'BASE', 'META']);
const sig = n => n.name + (n.attrs.id ? '#' + n.attrs.id : '') + (n.attrs.class ? '.' + n.attrs.class.trim().split(/\s+/).sort().join('.') : '');
const attrsOf = a => { const o = {}; for (let i = 0; a && i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; };
function learn(n, parent) {
  if (!n) return;
  if (n.nodeType === 1) {
    const r = { name: n.nodeName, attrs: attrsOf(n.attributes), parent, ours: false };
    nodes.set(n.nodeId, r);
    if (loadPhase) baseline.add(sig(r));
  }
  for (const c of n.children || []) learn(c, n.nodeId);
  if (n.contentDocument) learn(n.contentDocument, n.nodeId);
}
function tagText(r) {
  const keep = ['id', 'class', 'src', 'href', 'rel', 'type', 'name', 'style'];
  let s = '<' + r.name.toLowerCase();
  for (const k of keep) if (r.attrs[k] != null) {
    let v = String(r.attrs[k]); if (v.length > 60) v = v.slice(0, 57) + '…';
    s += ` ${k}="${v}"`;
  }
  for (const k of Object.keys(r.attrs)) if (!keep.includes(k) && s.length < 110) s += ` ${k}${r.attrs[k] ? `="${String(r.attrs[k]).slice(0, 30)}"` : ''}`;
  return s + '>';
}
const where = id => { const p = nodes.get(id); return p ? (p.name.toLowerCase() + (p.attrs.id ? '#' + p.attrs.id : '')) : ''; };
let domBuf = [], domTimer = null;
function onInserted(p) {
  if (RAW) log('raw dom insert', { parent: p.parentNodeId, name: p.node.nodeName, type: p.node.nodeType });
  const n = p.node;
  learn(n, p.parentNodeId);
  if (n.nodeType !== 1 || loadPhase) return;
  const r = nodes.get(n.nodeId);
  const parentOurs = nodes.get(p.parentNodeId)?.ours;
  if (parentOurs) { r.ours = true; return; }               // children of a shown tag come with it
  if (!LOUD.has(r.name) && baseline.has(sig(r))) return;
  r.ours = true;
  domBuf.push({ tag: tagText(r), sig: sig(r), parent: where(p.parentNodeId), kids: countEls(n) });
  clearTimeout(domTimer); domTimer = setTimeout(flushDom, 400);
}
const countEls = n => (n.children || []).reduce((s, c) => s + (c.nodeType === 1 ? 1 + countEls(c) : 0), 0);
function flushDom() {
  const b = domBuf; domBuf = []; if (!b.length) return;
  const key = b.map(x => x.sig).join('|');
  for (const x of b) log('dom', { tag: x.tag, parent: x.parent, children: x.kids || undefined });
  const last = entries.slice(-6).reverse().find(e => e.kind === 'dom' && e.key === key);
  if (last) { last.count++; touch(last); return; }
  add({ kind: 'dom', key, tags: b.slice(0, 4).map(x => x.tag), parent: b[0].parent, more: Math.max(0, b.length - 4), kids: b.reduce((s, x) => s + x.kids, 0), count: 1 });
}
function onRemoved(p) {
  const r = nodes.get(p.nodeId);
  if (r && r.ours && !nodes.get(r.parent)?.ours) {
    log('dom removed', { tag: tagText(r) });
    add({ kind: 'dom', removed: true, tags: [tagText(r)], key: 'rm ' + sig(r), count: 1 });
  }
  nodes.delete(p.nodeId);
}
function onAttr(p) {
  const r = nodes.get(p.nodeId); if (!r) return;
  r.attrs[p.name] = p.value;
  // attribute changes are shown only on tags the agent added (the game toggles its own all the time)
  if (r.ours && !loadPhase) {
    log('dom attr', { tag: r.name.toLowerCase(), name: p.name, value: p.value.slice(0, 200) });
    const key = 'attr ' + p.nodeId + ' ' + p.name;
    const last = entries.slice(-4).reverse().find(e => e.kind === 'attr' && e.key === key);
    if (last) { last.value = p.value.slice(0, 120); last.count++; touch(last); return; }
    add({ kind: 'attr', key, tag: r.name.toLowerCase(), name: p.name, value: p.value.slice(0, 120), count: 1 });
  }
}
async function loadDocument() {
  nodes = new Map();
  try { const { root } = await send('DOM.getDocument', { depth: -1 }); learn(root, 0); } catch (e) { log('note', { text: 'getDocument failed: ' + e.message }); }
}

// ---------- keys (isolated world listener -> binding) ----------
const KEYSRC = `(() => {
  // runs in our isolated world only; a restarted observer swaps its listeners instead of adding a second pair
  const W = globalThis, o = { capture: true, passive: true };
  if (W.__pc) { removeEventListener('keydown', W.__pc.k, o); removeEventListener('mousedown', W.__pc.m, o); }
  const say = x => { try { W.${BINDING}(JSON.stringify(x)); } catch {} };
  const k = e => say({ k: e.key, r: e.repeat, t: e.isTrusted, ts: e.timeStamp });
  const m = e => {
    const el = e.target && e.target.closest ? (e.target.closest('button,a,[role=button],input,canvas,img') || e.target) : null;
    // a short name a viewer can read: aria-label, title, or the first line of visible text when it is short
    const txt = el ? String(el.innerText || '').trim().split('\\n')[0].trim() : '';
    const what = el ? (el.getAttribute('aria-label') || el.getAttribute('title') || (txt.length && txt.length <= 28 ? txt : '') || el.tagName.toLowerCase()) : '';
    say({ c: 1, x: Math.round(e.clientX), y: Math.round(e.clientY), tag: el ? el.tagName.toLowerCase() : '', what, t: e.isTrusted, ts: e.timeStamp });
  };
  W.__pc = { k, m };
  addEventListener('keydown', k, o); addEventListener('mousedown', m, o);
})()`;
const ARROWS = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ' ': '␣', Enter: '⏎', Escape: 'Esc' };
let keyEntry = null;
const seenInput = new Set();
function onKey(k) {
  // one event seen by two of our worlds (a reattach makes a new one) has the same timeStamp: count it once
  const id = (k.c ? 'c' : k.k) + '@' + k.ts;
  if (k.ts != null) { if (seenInput.has(id)) return; seenInput.add(id); if (seenInput.size > 500) seenInput.delete(seenInput.values().next().value); }
  if (k.c) {
    log('click', { x: k.x, y: k.y, tag: k.tag, what: k.what });
    const last = entries[entries.length - 1];
    if (last && last.kind === 'click' && last.what === k.what && now() - last.t < 10) { last.count++; touch(last); return; }
    add({ kind: 'click', x: k.x, y: k.y, tag: k.tag, what: k.what, count: 1 }); return;
  }
  log('key', { key: k.k, repeat: k.r || undefined, trusted: k.t === false ? false : undefined });
  const t = now(), sym = ARROWS[k.k] || (k.k.length === 1 ? k.k : k.k);
  if (keyEntry && t - keyEntry.lastT < 2.5 && recent(keyEntry, 1)) {
    keyEntry.keys.push(sym); if (keyEntry.keys.length > 24) keyEntry.keys.splice(0, keyEntry.keys.length - 24);
    keyEntry.count++; keyEntry.lastT = t; keyEntry.dur = +(t - keyEntry.t).toFixed(1); touch(keyEntry); return;
  }
  keyEntry = add({ kind: 'keys', keys: [sym], count: 1, lastT: t, dur: 0 });
}

// ---------- navigation ----------
function onNavigated(p) {
  const f = p.frame; if (f.parentId) return;
  mainFrame = f.id;
  const reload = lastUrl === f.url;
  lastUrl = f.url;
  loadPhase = true; baseline = new Set();
  log(reload ? 'reload' : 'navigate', { url: f.url });
  if (/^data:/.test(f.url)) return;                          // the blank GAME WINDOW page
  navEntry = add({ kind: 'nav', reload, url: f.url, loaded: null });
}
function onLoad() {
  log('load');
  if (navEntry && navEntry.loaded == null) { navEntry.loaded = +(now() - navEntry.t).toFixed(1); touch(navEntry); }
  setTimeout(() => { if (Date.now() / 1000 - (navEntry ? navEntry.t : 0) >= 3.5) loadPhase = false; }, 4000);
}

// ---------- attach / reattach ----------
async function pickTarget() {
  const list = await (await fetch(CDP + '/json/list')).json();
  const pages = list.filter(t => t.type === 'page');
  return pages.find(p => /snake_arcade/.test(p.url)) || pages.find(p => p.title === 'GAME WINDOW') || null;
}
async function attach() {
  if (connecting) return; connecting = true;
  try {
    const t = await pickTarget();
    if (!t) return;
    if (ws && ws.readyState === 1 && targetId === t.id) return;
    // already on a page that is still the game: stay
    if (ws && ws.readyState === 1) {
      const list = await (await fetch(CDP + '/json/list')).json();
      const cur = list.find(x => x.id === targetId);
      if (cur && (/snake_arcade/.test(cur.url) || !/snake_arcade/.test(t.url))) return;
      try { ws.close(); } catch {}
    }
    contexts = new Map(); nodes = new Map(); loadPhase = true; baseline = new Set(); lastUrl = null;
    targetId = t.id; wsUrl = t.webSocketDebuggerUrl;
    ws = new WebSocket(wsUrl);
    ws.onmessage = m => onMessage(JSON.parse(m.data));
    ws.onclose = () => { log('detached'); ws = null; targetId = null; };
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error('open timeout')), 3000); });
    log('attached', { target: t.id, url: t.url });
    await send('Runtime.addBinding', { name: BINDING, executionContextName: WORLD });
    replaying = true;
    await send('Runtime.enable');
    replaying = false;
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: KEYSRC, worldName: WORLD });
    replaying = true;
    await send('Debugger.enable');
    replaying = false;
    await send('Debugger.setSkipAllPauses', { skip: true });
    await send('DOM.enable');
    const { frameTree } = await send('Page.getFrameTree');
    mainFrame = frameTree.frame.id; lastUrl = frameTree.frame.url;
    await loadDocument();
    // the document already there: our world now, then the listener in it
    const { executionContextId } = await send('Page.createIsolatedWorld', { frameId: mainFrame, worldName: WORLD });
    await send('Runtime.evaluate', { expression: KEYSRC, contextId: executionContextId });
    if (/snake_arcade/.test(lastUrl)) {
      const { result } = await send('Runtime.evaluate', { expression: 'document.readyState', contextId: executionContextId, returnByValue: true });
      if (result.value === 'complete') setTimeout(() => { loadPhase = false; }, 3000);
    }
  } catch (e) {
    log('note', { text: 'attach failed: ' + e.message });
    try { ws?.close(); } catch {}
  } finally { connecting = false; }
}
function onMessage(d) {
  if (d.id) { const p = pending.get(d.id); if (p) { pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } return; }
  const p = d.params || {};
  switch (d.method) {
    case 'Runtime.executionContextCreated': contexts.set(p.context.id, { name: p.context.name, isDefault: !!(p.context.auxData && p.context.auxData.isDefault) }); break;
    case 'Runtime.executionContextDestroyed': contexts.delete(p.executionContextId); break;
    case 'Runtime.executionContextsCleared': contexts = new Map(); agentScripts.clear(); byScript.clear(); break;   // new document: scriptIds may restart (see onScript)
    case 'Runtime.bindingCalled': if (p.name === BINDING) { try { onKey(JSON.parse(p.payload)); } catch {} } break;
    case 'Runtime.consoleAPICalled': onConsole(p); break;
    case 'Runtime.exceptionThrown': onException(p); break;
    case 'Debugger.scriptParsed': onScript(p).catch(() => {}); break;
    case 'Debugger.paused': send('Debugger.resume').catch(() => {}); break;   // belt and braces: never hold the page
    case 'DOM.documentUpdated': loadDocument(); break;
    case 'DOM.setChildNodes': for (const n of p.nodes || []) learn(n, p.parentId); break;
    case 'DOM.childNodeInserted': onInserted(p); break;
    case 'DOM.childNodeRemoved': onRemoved(p); break;
    case 'DOM.attributeModified': onAttr(p); break;
    case 'Page.frameNavigated': onNavigated(p); break;
    case 'Page.loadEventFired': onLoad(); break;
  }
}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const u = new URL(req.url, 'http://x');
  const since = Number(u.searchParams.get('since') || 0);
  // an entry still fetching its source holds back everything after it, so rows arrive in order
  const cut = entries.findIndex(e => e.pending);
  const ready = cut < 0 ? entries : entries.slice(0, cut);
  const v = cut < 0 ? V : Math.min(...entries.slice(cut).map(e => e.v)) - 1;
  res.end(JSON.stringify({ v, attached: !!(ws && ws.readyState === 1), url: lastUrl, now: now(),
    entries: ready.filter(e => e.v > since) }));
}).listen(PORT, '127.0.0.1', () => log('console up', { port: PORT }));

attach(); setInterval(attach, 500);
