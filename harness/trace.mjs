// trace.mjs <meta-dir> [--port 9222] [--lite]: Chrome's own performance trace of one round, for the DevTools
// Performance panel (or Perfetto) later. CDP Tracing domain only: it never runs anything in the page.
// How: the Performance panel needs the page's frames in the trace's TracingStartedInBrowser event, and Chrome writes
// them only when the trace is started from a session on the page. But a trace started from the page's session is
// dropped by Chrome when that tab closes (tested). So: a 0.2 s probe trace from a page session to get Chrome's own
// frames record, then the real trace from the browser session (it survives the agent closing or opening tabs and
// covers every process), with the probe's frames written into its TracingStartedInBrowser while the stream is saved.
// Prints JSON lines on stdout: {"event":"started"} once tracing is on; on SIGINT/SIGTERM it ends the trace, streams
// it to <meta>/trace/trace.json.gz and prints {"event":"done",...}. Other outcomes: "busy" (a trace was already
// running, maybe the agent's: exit 0, no retry), "lost" (the browser went away mid-trace: Chrome keeps the trace in
// its own memory, so nothing can be saved; exit 3), "error" (exit 1).
// --lite drops async-stack bookkeeping and script sources (see TRIM below), for a smaller file.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const meta = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--port');
if (!meta) { console.error('usage: node trace.mjs <meta-dir> [--port 9222] [--lite]'); process.exit(2); }
const port = Number(args.includes('--port') ? args[args.indexOf('--port') + 1] : 9222);
const lite = args.includes('--lite');
const outDir = path.join(meta, 'trace');
const say = o => process.stdout.write(JSON.stringify({ t: Date.now(), ...o }) + '\n');

// The categories DevTools' Performance panel records by default (its TimelineController list), minus screenshots. Not
// 'benchmark' or the layers category (advanced paint instrumentation): in a 2-minute test they were 330 of 780 MB.
const FULL = [
  'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame',
  'disabled-by-default-devtools.timeline.stack',
  'disabled-by-default-devtools.target-rundown', 'disabled-by-default-devtools.v8-source-rundown',
  'disabled-by-default-devtools.v8-source-rundown-sources',
  'v8.execute', 'v8', 'disabled-by-default-v8.compile', 'disabled-by-default-v8.cpu_profiler', 'disabled-by-default-v8.inspector',
  'blink.console', 'blink.user_timing', 'loading', 'latencyInfo', 'input', 'cppgc', 'disabled-by-default-lighthouse',
];
// TRIM (--lite): async-stack bookkeeping and script sources, the largest parts the panel can do without
const TRIM = new Set(['disabled-by-default-v8.inspector', 'disabled-by-default-devtools.v8-source-rundown-sources']);
const categories = lite ? FULL.filter(c => !TRIM.has(c)) : FULL;

let ws, id = 0, phase = 'connecting', stopping = false, startedAt = 0, usage = 0, tracedSeconds = 0;
let onComplete = null, pageInfo = null, frames = null;
const pending = new Map();
const send = (method, params = {}, ms = 15000, sessionId) => new Promise((res, rej) => {
  if (!ws || ws.readyState !== 1) return rej(new Error('browser connection closed'));
  const i = ++id; pending.set(i, { res, rej });
  ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  setTimeout(() => pending.has(i) && (pending.delete(i), rej(new Error('timeout ' + method))), ms);
});
const complete = () => Promise.race([new Promise(res => { onComplete = res; }),
  new Promise((_, rej) => setTimeout(() => rej(new Error('no tracingComplete in 120 s')), 120000))]);
const busy = e => { say({ event: 'busy', note: 'a trace is already running in this browser (the agent?); not tracing this round', error: e.message }); process.exit(0); };

// read a stream handle chunk by chunk
async function* readStream(handle, sessionId) {
  for (;;) {
    const r = await send('IO.read', { handle, size: 4 << 20 }, 60000, sessionId);
    if (r.data) yield Buffer.from(r.data, r.base64Encoded ? 'base64' : 'utf8');
    if (r.eof) break;
  }
  await send('IO.close', { handle }, 5000, sessionId).catch(() => {});
}

// the probe: Chrome's own frames record for the game page (frame id, url, renderer pid)
async function probeFrames(targetId) {
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  try {
    await send('Tracing.start', { transferMode: 'ReturnAsStream', traceConfig: { includedCategories: ['disabled-by-default-devtools.timeline'], excludedCategories: ['*'] } }, 15000, sessionId);
    await new Promise(r => setTimeout(r, 200));
    const done = complete();
    await send('Tracing.end', {}, 15000, sessionId);
    const { stream } = await done;
    let text = ''; for await (const b of readStream(stream, sessionId)) text += b.toString('utf8');
    const line = text.split('\n').find(l => l.includes('"TracingStartedInBrowser"'));
    const ev = line && JSON.parse(line.trim().replace(/,$/, '').replace(/\],"metadata":.*$/, ''));
    return ev && ev.args && ev.args.data || null;
  } finally { await send('Target.detachFromTarget', { sessionId }).catch(() => {}); }
}

async function main() {
  let ver;
  try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); }
  catch (e) { say({ event: 'error', error: `no browser on port ${port}: ${e.message}` }); process.exit(1); }
  ws = new WebSocket(ver.webSocketDebuggerUrl);
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const p = pending.get(d.id); pending.delete(d.id);
      d.error ? p.rej(Object.assign(new Error(d.error.message), { code: d.error.code })) : p.res(d.result);
    } else if (d.method === 'Tracing.tracingComplete') onComplete && onComplete(d.params);
    else if (d.method === 'Tracing.bufferUsage') {
      usage = d.params.percentFull ?? d.params.value ?? usage;
      if (usage >= 0.9 && !main.warned) { main.warned = true; say({ event: 'warning', note: 'trace buffer 90% full', percentFull: usage }); }
    }
  };
  ws.onclose = () => {
    for (const p of pending.values()) p.rej(new Error('browser connection closed'));
    pending.clear();
    if (phase === 'tracing' || phase === 'ending') {
      say({ event: 'lost', note: 'the browser closed before the trace was saved; Chrome holds the trace in its own memory, so nothing was written', seconds: +((Date.now() - startedAt) / 1000).toFixed(1) });
      process.exit(3);
    }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket error')); })
    .catch(e => { say({ event: 'error', error: e.message }); process.exit(1); });

  try {
    const { targetInfos } = await send('Target.getTargets');
    const pages = targetInfos.filter(t => t.type === 'page');
    const page = pages.find(t => /snake_arcade/.test(t.url)) || pages.find(t => t.title === 'Snake') || pages[0];
    if (!page) throw new Error('no page target');
    pageInfo = { targetId: page.targetId, url: page.url };
    frames = await probeFrames(page.targetId);
  } catch (e) {
    if (/already/i.test(e.message)) busy(e);
    say({ event: 'warning', note: 'no frames record for the game page; the Performance panel may refuse the file (trace-cut.mjs cannot fix that)', error: e.message });
  }
  try {
    await send('Tracing.start', {
      transferMode: 'ReturnAsStream', streamFormat: 'json', streamCompression: 'none',   // we gzip it ourselves, after the patch
      bufferUsageReportingInterval: 5000,
      traceConfig: {
        recordMode: 'recordUntilFull', traceBufferSizeInKb: 1024 * 1024,   // 1 GB cap: a 10-minute round never fills it
        includedCategories: categories, excludedCategories: ['*'],
      },
    });
  } catch (e) {
    if (/already/i.test(e.message)) busy(e);
    say({ event: 'error', error: 'Tracing.start: ' + e.message }); process.exit(1);
  }
  phase = 'tracing'; startedAt = Date.now();
  say({ event: 'started', port, lite, categories: categories.length, page: pageInfo && pageInfo.url, frames: frames ? frames.frames?.length ?? 0 : 0 });
  if (stopping) stop();
}

async function stop() {
  if (phase !== 'tracing') { stopping = true; return; }
  phase = 'ending';
  try {
    tracedSeconds = +((Date.now() - startedAt) / 1000).toFixed(1);
    const done = complete();
    await send('Tracing.end', {}, 30000);
    const c = await done;
    if (!c.stream) throw new Error('tracingComplete carried no stream' + (c.dataLossOccurred ? ' (data loss)' : ''));
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, 'trace.json.gz');
    const gz = zlib.createGzip({ level: 4 }); const out = fs.createWriteStream(file + '.part'); gz.pipe(out);
    const write = b => gz.write(b) || new Promise(r => gz.once('drain', r));
    // the frames record goes into TracingStartedInBrowser, which comes in the first lines; after that, pass through
    let head = frames ? '' : null, raw = 0, patched = false;
    for await (const b of readStream(c.stream)) {
      raw += b.length;
      if (head === null) { await write(b); continue; }
      head += b.toString('utf8');
      const m = head.match(/\{[^\n]*"name":"TracingStartedInBrowser"[^\n]*\}/);
      if (m) {
        const ev = JSON.parse(m[0]); ev.args = { ...(ev.args || {}), data: frames };
        head = head.slice(0, m.index) + JSON.stringify(ev) + head.slice(m.index + m[0].length); patched = true;
      }
      if (m || head.length > 64 << 20) { await write(head); head = null; }
    }
    if (head) await write(head);
    gz.end(); await new Promise(r => out.on('finish', r));
    fs.renameSync(file + '.part', file);
    phase = 'done';
    say({ event: 'done', file, bytes: fs.statSync(file).size, rawBytes: raw, framesPatched: patched, seconds: tracedSeconds,
      saveSeconds: +((Date.now() - startedAt) / 1000 - tracedSeconds).toFixed(1), dataLoss: !!c.dataLossOccurred, lite });
    process.exit(0);
  } catch (e) {
    if (phase === 'done') return;
    say({ event: 'error', error: 'saving the trace: ' + e.message }); process.exit(1);
  }
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', () => {});       // detached from the launching shell: a closed terminal is not a stop
main();
