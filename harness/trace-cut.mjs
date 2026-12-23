// trace-cut.mjs <trace.json.gz> <from-s> <to-s> [out.json.gz]: a slice of a round's trace small enough for the DevTools
// Performance panel (a whole 10-minute round is ~2 GB of JSON, too much for it). Times are seconds from the trace's
// start (TracingStartedInBrowser). Keeps the metadata, the trace-start and rundown events the panel needs, the CPU
// profile header, and every event that overlaps the window. Streams line by line: never holds the whole trace.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';

const [src, fromS, toS, outArg] = process.argv.slice(2);
if (!src || fromS === undefined || toS === undefined) { console.error('usage: node trace-cut.mjs <trace.json.gz> <from-s> <to-s> [out.json.gz]'); process.exit(2); }
const out = outArg || src.replace(/(\.json)?(\.gz)?$/, `-${fromS}-${toS}s.json.gz`);
const ALWAYS = new Set(['TracingStartedInBrowser', 'TracingStartedInPage', 'Profile', 'SetLayerTreeId', 'TracingSessionIdForWorker',
  'FrameCommittedInBrowser', 'CpuProfiler::StartProfiling', 'ScriptCatchup', 'StackFrames']);
const lines = () => readline.createInterface({ input: fs.createReadStream(src).pipe(zlib.createGunzip()), crlfDelay: Infinity });
const parse = l => { l = l.trim(); const m = l.indexOf('}],"metadata":'); if (m > 0) l = l.slice(0, m + 1); if (l.endsWith(',')) l = l.slice(0, -1); if (!l.startsWith('{"') || l.startsWith('{"traceEvents"')) return null; try { return JSON.parse(l); } catch { return null; } };

// pass 1: the trace's start
let t0 = null;
for await (const l of lines()) { if (!l.includes('TracingStartedInBrowser')) continue; const e = parse(l); if (e && e.name === 'TracingStartedInBrowser') { t0 = e.ts; break; } }
if (t0 === null) { console.error('no TracingStartedInBrowser in ' + src); process.exit(1); }
const a = t0 + Number(fromS) * 1e6, b = t0 + Number(toS) * 1e6;

// pass 2: write the slice
const gz = zlib.createGzip(); const ws = fs.createWriteStream(out); gz.pipe(ws);
const write = s => gz.write(s) || new Promise(r => gz.once('drain', r));
await write('{"traceEvents":[\n');
let n = 0, kept = 0, first = true;
// CPU profile chunks build on each other: nodes are declared once, sample times are deltas from the previous sample.
// A chunk before the window is dropped, but its nodes and its time are carried into the next kept chunk.
const carry = new Map();   // pid:id -> { nodes, dt }
for await (const l of lines()) {
  const e = parse(l); if (!e || !e.ph) continue; n++;
  if (e.name === 'ProfileChunk') {
    const k = e.pid + ':' + e.id, c = carry.get(k) || { nodes: [], dt: 0 }; carry.set(k, c);
    const cp = (e.args.data || {}).cpuProfile || {}, td = (e.args.data || {}).timeDeltas || [];
    if (e.ts < a) { c.nodes.push(...(cp.nodes || [])); c.dt += td.reduce((x, y) => x + y, 0); continue; }
    if (e.ts > b + 1e6) continue;
    if (c.nodes.length || c.dt) {
      cp.nodes = [...c.nodes, ...(cp.nodes || [])]; e.args.data.cpuProfile = cp;
      c.nodes = [];
      if (td.length) { td[0] += c.dt; c.dt = 0; }   // no samples in this chunk: keep carrying the time
    }
  }
  const inside = e.ts + (e.dur || 0) >= a && e.ts <= b;
  const keep = e.ph === 'M' || inside || ALWAYS.has(e.name) || /rundown/.test(e.cat || '');
  if (!keep) continue;
  // set-up events from outside the window are moved to its start, so the panel's ruler covers only the window
  if (!inside && e.ph !== 'M' && e.ts) { e.ts = e.ts < a ? a : b; if (e.dur) e.dur = 0; }
  await write((first ? '' : ',\n') + JSON.stringify(e)); first = false; kept++;
}
await write('\n]}\n'); gz.end();
await new Promise(r => ws.on('finish', r));
console.log(JSON.stringify({ out, events: n, kept, bytes: fs.statSync(out).size }));
