// act3.mjs <meta-dir>: act 3's board. Sets the slowest snake and the large board in the game's own Settings (1 apple is the
// default), by clicking, as a person would. Then it only reads: every game, turn, apple, death and board change goes to
// <meta>/games.ndjson (epoch seconds), the score record of the round. launch.sh waits for the "ready" line.
// ACT3_NOWALLS=1 also picks the infinity mode (no walls).
// A page reload puts the board back to normal, so it sets it again ("board reset").
import fs from 'node:fs';
import path from 'node:path';
const meta = process.argv[2], CDP = process.env.ACT3_CDP || 'http://127.0.0.1:9222';
const NOWALLS = !!process.env.ACT3_NOWALLS;   // the game's own infinity mode: no walls, the snake comes back on the other side
const out = path.join(meta, 'games.ndjson');
const put = o => fs.appendFileSync(out, JSON.stringify(o) + '\n');
const log = (ev, x = {}) => put({ t: +(Date.now() / 1000).toFixed(3), ev, ...x });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRC = '\n//# sourceURL=race-alarm\n';   // console.mjs leaves these out of the PAGE CONSOLE
let ws, id = 0, h = null, seen = 0, busy = false, ready = false; const P = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { if (ws?.readyState !== 1) return rej(new Error('no ws'));
  const i = ++id, t = setTimeout(() => { P.delete(i); rej(new Error('timeout ' + method)); }, 5000);
  P.set(i, d => { clearTimeout(t); d.error ? rej(new Error(d.error.message)) : res(d.result); }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => (await send('Runtime.evaluate', { expression: e + SRC, returnByValue: true })).result?.value;
async function connect() {
  const t = (await (await fetch(CDP + '/json/list')).json()).find(x => x.type === 'page' && /snake_arcade/.test(x.url)); if (!t) throw new Error('no game page');
  const s = new WebSocket(t.webSocketDebuggerUrl);
  s.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { P.get(d.id)?.(d); P.delete(d.id); } else if (d.method === 'Runtime.executionContextsCleared') { if (h) log('reloaded'); h = null; } };
  s.onclose = () => { if (ws === s) { ws = null; h = null; } };
  await new Promise((r, j) => { s.onopen = r; s.onerror = () => j(new Error('ws')); }); ws = s; await send('Runtime.enable');
}
const at = async (q, what) => { const v = await ev(`(()=>{const e=${q};if(!e)return'';const r=e.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()`);
  if (!v) throw new Error('not found: ' + what); const [x, y] = JSON.parse(v);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(700); };
const txt = s => `[...document.querySelectorAll('*')].find(e=>e.children.length===0&&e.textContent.trim()==='${s}'&&e.offsetWidth)`;
async function preset() {
  await at(txt('Settings'), 'Settings');
  for (const i of ['speed_02', 'size_02', ...(NOWALLS ? ['trophy_02', 'trophy_03', 'trophy_04'] : [])])   // the mode row scrolls one step per click
    await at(`[...document.querySelectorAll('img')].filter(i=>i.src.endsWith('/${i}.png')&&i.offsetWidth).pop()`, i);
  await at(`[...document.querySelectorAll('img,div,button,svg')].find(e=>/back/i.test(e.getAttribute('aria-label')||e.src||'')&&e.getBoundingClientRect().width)||${txt('Settings')}||document.body`, 'back');
}
const FIND = `(function(){return this.find(x=>{try{return Object.hasOwn(x,'settings')&&Object.hasOwn(x,'menu')&&x.ub&&x.ub.oa}catch{return false}})})` + SRC;
const WATCH = `(function(){const g=this,S={n:0,q:'[]',w:0,h:0,ms:0,apples:0,auto:false},E=[];let L=null;const put=o=>{E.push(o);S.n=E.length;S.q=JSON.stringify(E.slice(-80))};setInterval(()=>{try{const m=g.ub,N={s:m.Li,o:!!m.xj,d:m.oa.direction,w:m.ka.oa.width,hh:m.ka.oa.height,ms:Math.round(m[Object.keys(m).find(k=>/Ha$/.test(k)&&typeof m[k]==='number')])||0,h:[m.oa.Te[0].x,m.oa.Te[0].y],a:!!g.settings.autoplay,c:g.settings.Ca,z:g.settings.Ra+'/'+g.settings.Ta};const T=Date.now()/1000;S.w=N.w;S.h=N.hh;S.ms=N.ms;S.apples=N.c;S.auto=N.a;S.set=JSON.stringify(Object.entries(g.settings).filter(([k,v])=>k!=='autoplay'&&k!=='La'&&typeof v==='number'));
if(!L||N.w!==L.w||N.ms!==L.ms||N.c!==L.c||N.a!==L.a||N.z!==L.z)put({t:T,ev:'board',speedSize:N.z,w:N.w,h:N.hh,ms:N.ms,apples:N.c,auto:N.a});if(L){if(N.d!==L.d&&N.d!=='NONE')put({t:T,ev:L.d==='NONE'?'START':'turn',d:N.d,at:N.h});if(N.s>L.s)put({t:T,ev:'ate',s:N.s});if(N.o&&!L.o)put({t:T,ev:'DEAD',s:L.s,at:N.h})}L=N}catch(e){S.err=String(e)}},10);return S})` + SRC;
const isSet = a => { const s = Object.fromEntries(JSON.parse(a.set || '[]')); return s.Ra === 2 && s.Ta === 2 && s.Ca === 0 && s.yb === (NOWALLS ? 4 : 0); };   // speed, board size, apples, mode
const read = async () => Object.fromEntries((await send('Runtime.getProperties', { objectId: h, ownProperties: true })).result.map(p => [p.name, p.value?.value]));
async function arm() {
  const p = (await send('Runtime.evaluate', { expression: 'Object.prototype' + SRC })).result;
  const o = (await send('Runtime.queryObjects', { prototypeObjectId: p.objectId, objectGroup: 'find' })).objects;
  const g = (await send('Runtime.callFunctionOn', { objectId: o.objectId, functionDeclaration: FIND, objectGroup: 'game' })).result;
  await send('Runtime.releaseObjectGroup', { objectGroup: 'find' }); if (!g?.objectId) return false;
  h = (await send('Runtime.callFunctionOn', { objectId: g.objectId, functionDeclaration: WATCH, objectGroup: 'game' })).result.objectId; seen = 0; log('watching'); return true;
}
async function loop() {
  if (busy) return; busy = true;
  try {
    if (!ws) await connect();
    if (!h) { if (!(await arm())) return; await sleep(400); const a = await read(); if (!ready) log('before', { set: a.set });
      if (!isSet(a)) { if (ready) log('board reset'); await preset(); await sleep(400); } }
    const S = await read();
    if (S.n > seen) { for (const e of JSON.parse(S.q).slice(-(S.n - seen))) put(e); seen = S.n; }
    if (!ready && process.env.ACT3_SHOT !== '0') { const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(path.join(meta, 'board.jpg'), Buffer.from(s.data, 'base64')); }
    if (!ready) { if (!isSet(S)) throw new Error('board not set: ' + S.set); ready = true; log('ready', { w: S.w, h: S.h, ms: S.ms, apples: S.apples, set: S.set }); }
  } catch (e) { if (!ready) log('note', { text: e.message }); if (/no ws|closed/.test(e.message)) ws = null; h = /context|not find/i.test(e.message) ? null : h; }
  finally { busy = false; }
}
setInterval(loop, 300);
