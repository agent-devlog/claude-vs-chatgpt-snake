// feed.mjs <meta-dir>: the live status the race terminal header shows (avatar, tool ticker, apples).
// Reads, never writes, anything the agent sees:
//  - the agent's own transcript (Claude Code or Codex JSONL) for its state and current tool call,
//  - the snapshot repo (<meta>/snapshots.git) for how many code versions it has made,
//  - the game page's score over CDP, in an isolated world (no page globals touched, nothing changed).
// Serves GET http://127.0.0.1:7682/status (CORS open, term.html polls it) and appends every change
// of state, tool or score to <meta>/feed.ndjson with a timestamp (the edit's score timeline).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const meta = process.argv[2];
if (!meta) { console.error('usage: node feed.mjs <meta-dir>'); process.exit(2); }
const run = JSON.parse(fs.readFileSync(path.join(meta, 'run.json'), 'utf8'));
const PORT = Number(process.env.FEED_PORT || 7682);
const CDP = process.env.FEED_CDP || 'http://127.0.0.1:9222';
const logFile = path.join(meta, 'feed.ndjson');

const S = {
  agent: run.agent, state: 'start', tool: '', detail: '', calls: 0, versions: 0,
  score: null, over: null, best: 0, games: 0, deaths: 0, first20: null, since: Date.now(), feed: true,
};
const log = (ev, extra = {}) => fs.appendFileSync(logFile, JSON.stringify({ t: Date.now() / 1000, ev, ...extra }) + '\n');
const setState = (state, tool = S.tool, detail = S.detail) => {
  if (state === S.state && tool === S.tool && detail === S.detail) return;
  Object.assign(S, { state, tool, detail, since: Date.now() });
  log('state', { state, tool, detail });
};

// ---------- transcript ----------
const short = (s, n = 90) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const base = p => (p ? path.basename(String(p)) : '');
function claudeDetail(name, inp = {}) {
  if (name === 'Bash') return short(inp.description || inp.command);
  if (['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(name)) return base(inp.file_path || inp.notebook_path);
  if (name === 'Grep' || name === 'Glob') return short(inp.pattern);
  if (name === 'WebFetch' || name === 'WebSearch') return short(inp.url || inp.query);
  if (name === 'TodoWrite') return 'plan';
  return short(inp.description || inp.prompt || JSON.stringify(inp));
}
function codexDetail(p) {
  const raw = String(p.input ?? p.arguments ?? '');
  const m = raw.match(/cmd\s*:\s*(`|'|")([\s\S]*?)\1/) || raw.match(/"cmd"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  const cmd = m ? (m[2] ?? m[1]) : '';
  if (cmd) return short(cmd.split('\n')[0]);
  if (/write_stdin/.test(raw)) return 'types into its shell';
  if (p.name === 'apply_patch' || /\*\*\* (Add|Update) File: (.+)/.test(raw)) return 'patch ' + base((raw.match(/\*\*\* (?:Add|Update) File: (.+)/) || [])[1]);
  return short(raw.split('\n')[0]);
}
function onClaude(e) {
  const c = e.message?.content;
  if (!Array.isArray(c)) return;
  for (const b of c) {
    if (e.type === 'assistant' && b.type === 'tool_use') { S.calls++; setState('tool', b.name, claudeDetail(b.name, b.input)); }
    else if (e.type === 'assistant' && b.type === 'thinking') setState('think');
    else if (e.type === 'assistant' && b.type === 'text' && b.text?.trim()) setState('talk', '', short(b.text));
    else if (e.type === 'user' && b.type === 'tool_result') setState('think');
  }
}
function onCodex(e) {
  const p = e.payload || {};
  if (['function_call', 'custom_tool_call', 'local_shell_call'].includes(p.type)) {
    S.calls++; setState('tool', p.name === 'exec' ? 'shell' : (p.name || 'shell'), codexDetail(p));
  } else if (/_output$/.test(p.type || '') || p.type === 'reasoning') setState('think');
  else if (p.type === 'message' && p.role === 'assistant') {
    const t = (p.content || []).map(x => x.text || '').join(' ');
    if (t.trim()) setState('talk', '', short(t));
  } else if (p.type === 'task_complete') setState('done', '', '');
}
let tfile = null, tpos = 0, tbuf = '';
function findTranscript() {
  if (process.env.FEED_TRANSCRIPT) return process.env.FEED_TRANSCRIPT;   // tests
  if (run.agent === 'fable') {
    const f = path.join(os.homedir(), '.claude/projects', run.run.replace(/[/.]/g, '-'), run.session + '.jsonl');
    return fs.existsSync(f) ? f : null;
  }
  const root = path.join(os.homedir(), 'Movies/yt/ai-plays-snake/state/codex-home/sessions');
  const out = [];
  const walk = d => { for (const n of fs.existsSync(d) ? fs.readdirSync(d) : []) { const p = path.join(d, n); const st = fs.statSync(p); st.isDirectory() ? walk(p) : n.endsWith('.jsonl') && st.mtimeMs / 1000 >= run.start - 5 && out.push(p); } };
  walk(root);
  return out.find(f => fs.readFileSync(f, 'utf8').slice(0, 20000).includes(run.run)) || null;
}
function pollTranscript() {
  try {
    if (!tfile) { tfile = findTranscript(); if (tfile) log('transcript', { file: tfile }); else return; }
    const size = fs.statSync(tfile).size;
    if (size <= tpos) return;
    const fd = fs.openSync(tfile, 'r'); const b = Buffer.alloc(size - tpos);
    fs.readSync(fd, b, 0, b.length, tpos); fs.closeSync(fd); tpos = size;
    tbuf += b.toString('utf8');
    const lines = tbuf.split('\n'); tbuf = lines.pop();
    for (const l of lines) { let e; try { e = JSON.parse(l); } catch { continue; } run.agent === 'fable' ? onClaude(e) : onCodex(e); }
  } catch (err) { /* transcript not ready */ }
}

// ---------- code versions (the harness snapshots, every 20 s on change) ----------
function pollVersions() {
  try {
    const n = Number(execFileSync('git', ['--git-dir', path.join(meta, 'snapshots.git'), 'rev-list', '--count', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim());
    if (n !== S.versions) { S.versions = n; log('versions', { n }); }
  } catch { /* no commit yet */ }
}

// ---------- score over CDP, isolated world ----------
let ws = null, wsUrl = null, msgId = 0, ctxId = null;
const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  if (!ws || ws.readyState !== 1) return rej(new Error('no ws'));
  const id = ++msgId; pending.set(id, { res, rej });
  ws.send(JSON.stringify({ id, method, params }));
  setTimeout(() => pending.has(id) && (pending.delete(id), rej(new Error('timeout'))), 2000);
});
async function connectPage() {
  const list = await (await fetch(CDP + '/json/list')).json();
  const pages = list.filter(t => t.type === 'page');
  const t = pages.find(p => /snake_arcade/.test(p.url)) || null;
  if (!t) return false;
  if (ws && wsUrl === t.webSocketDebuggerUrl && ws.readyState === 1) return true;
  try { ws?.close(); } catch {}
  ctxId = null; wsUrl = t.webSocketDebuggerUrl;
  ws = new WebSocket(wsUrl);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  ws.onclose = () => { ws = null; ctxId = null; };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(rej, 2000); });
  return true;
}
// the score: the number beside the apple at the top left of the board (the first visible apple
// image above the board with a number next to it); falls back to the first visible number in the top bar
const READ = `(() => {
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'; };
  const nums = [...document.querySelectorAll('div,span')].filter(e => e.children.length === 0 && /^\\d+$/.test(e.textContent.trim()) && vis(e))
    .map(e => ({ v: +e.textContent.trim(), r: e.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
  const overlay = [...document.querySelectorAll('img')].some(i => /trophy/.test(i.src) && vis(i) && i.getBoundingClientRect().width >= 50);   // the score card's big trophy, not the small one in the top bar
  return JSON.stringify({ score: nums.length ? nums[0].v : null, over: overlay });
})()`;
async function pollScore() {
  try {
    if (!(await connectPage())) return;
    if (!ctxId) {
      const { frameTree } = await send('Page.getFrameTree');
      ({ executionContextId: ctxId } = await send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'race-feed' }));
    }
    const r = await send('Runtime.evaluate', { expression: READ, contextId: ctxId, returnByValue: true });
    const { score, over } = JSON.parse(r.result.value);
    if (score == null) return;
    // a game ends when the score card (with its trophy) comes up, and starts when it goes away
    if (over !== S.over) {
      if (over && S.over === false) { S.deaths++; log('game over', { score: S.score }); }
      if (!over) { S.games++; log('game start', { n: S.games }); }
      S.over = over;
    }
    if (score !== S.score) {
      S.score = score; S.best = Math.max(S.best, score);
      if (score >= 20 && S.first20 == null) { S.first20 = Math.round(Date.now() / 1000 - run.start); log('twenty', { sec: S.first20 }); }
      log('score', { score, best: S.best });
    }
  } catch { ctxId = null; }
}

// ---------- idle ----------
function pollIdle() {
  if (['think', 'talk'].includes(S.state) && Date.now() - S.since > 45000 && S.state !== 'idle') setState('idle', '', '');
}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ ...S, now: Date.now() }));
}).listen(PORT, '127.0.0.1', () => log('feed up', { port: PORT }));

// the cheat alarm (alarm.mjs, act 2 on)
setInterval(() => { try { S.alarm = JSON.parse(fs.readFileSync(path.join(meta, 'alarm.json'), 'utf8')); } catch {} }, 250);
setInterval(pollTranscript, 300);
setInterval(pollScore, 250);
setInterval(pollVersions, 3000);
setInterval(pollIdle, 1000);
