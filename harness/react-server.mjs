// node react-server.mjs [--port 7690]: one page per round, the 2x replay plays and the owner talks over it. yt's own free-take page
// and take recorder (the one that streams raw samples to disk), with a round switch and "what it did" under F. Takes are new locked
// files in react/takes/<round>/; state.json there keeps where on the replay each one started (the replay runs at 2x).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const yt = path.join(os.homedir(), 'Desktop/web/youtube/video-editing/tools')
const { createTakeRecorder, RATE } = await import(`${yt}/voice/lib/take-recorder.mjs`)
const { freePage } = await import(`${yt}/voice/lib/free-page.mjs`)
const { serveFile } = await import(`${yt}/roughcut/review.mjs`)
const { json, notFound, send, startTokenServer } = await import(`${yt}/audio/lib/sfx-server.mjs`)
const { protect } = await import(`${yt}/rec/lib/protect.mjs`)

const dir = path.join(os.homedir(), 'Movies/yt/ai-plays-snake/react')
const root = process.env.REACT_TAKES ?? path.join(dir, 'takes')
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 7690
const rounds = JSON.parse(fs.readFileSync(path.join(dir, 'rounds.json'), 'utf8'))
fs.mkdirSync(root, { recursive: true })
const stateFile = path.join(root, 'state.json')
const read = () => (fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {})
const write = (s) => { fs.writeFileSync(`${stateFile}.tmp`, JSON.stringify(s, null, 1)); fs.renameSync(`${stateFile}.tmp`, stateFile) }
// a take the owner reset stays on disk and in state.json, marked reset; the page doesn't list it
const kept = (id) => (read()[id] ?? []).filter((t) => !t.reset)
const recs = {}
for (const r of rounds) {
  recs[r.id] = createTakeRecorder({
    takes: path.join(root, r.id), openDir: path.join(root, '.open', r.id), lock: protect, log: (l) => console.log(`${r.id}: ${l}`),
    onSaved({ file, offset, dur }) {
      const s = read(); const list = (s[r.id] ??= [])
      if (!list.some((t) => t.file === file)) list.push({ file, offset: +offset.toFixed(3), dur: +dur.toFixed(3), at: new Date().toISOString(), replay: `${r.file}.mp4`, speed: 2 })
      write(s); console.log(`round ${r.id}: ${file} saved, ${dur.toFixed(1)} s from replay second ${offset.toFixed(1)}`)
    },
  })
  recs[r.id].recoverOpen()
}
setInterval(() => Object.values(recs).forEach((r) => r.sweep()), 2000).unref()

const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
// a replay still being made has no index at its front yet
const ready = (r) => {
  const f = path.join(dir, `${r.file}.mp4`)
  if (!fs.existsSync(f)) return false
  const h = fs.openSync(f, 'r'), b = Buffer.alloc(64); fs.readSync(h, b, 0, 64, 0); fs.closeSync(h)
  return b.includes('moov')
}
function page(r) {
  const i = rounds.indexOf(r), s = read(), opt = rounds.map((x) => `<option value="${x.id}"${x === r ? ' selected' : ''}>${s[x.id]?.some((t) => !t.reset) ? '✓ ' : ''}${esc(x.title)}${ready(x) ? '' : ' (not ready yet)'}</option>`).join('')
  const head = `<div id="first"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button id="prev"${i ? '' : ' disabled'}>←</button><select id="round" style="font:inherit;padding:8px">${opt}</select><button id="next"${i < rounds.length - 1 ? '' : ' disabled'}>→</button><button id="bF">What it did (F)</button></div><ul id="facts" hidden style="font-size:18px;margin:10px 0 0">${r.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>`
  const js = `<script>{const ids=${JSON.stringify(rounds.map((x) => x.id))},i=${i};const go=(id)=>{if(mode!=='rec')location.href='../'+id+'/'};
$('round').onchange=(e)=>go(e.target.value);$('prev').onclick=()=>go(ids[i-1]);$('next').onclick=()=>go(ids[i+1]);
const f=()=>{$('facts').hidden=!$('facts').hidden};$('bF').onclick=f;addEventListener('keydown',(e)=>{if(e.target.tagName!=='SELECT'&&e.code==='KeyF'&&!e.metaKey&&!e.ctrlKey)f()});
const reset=async()=>{if(window.resetting)return;window.resetting=true;try{await stopRec();v.pause();v.currentTime=0;$('facts').hidden=true}finally{window.resetting=false}};$('bReset').onclick=reset;addEventListener('keydown',(e)=>{if(e.target.tagName!=='SELECT'&&e.code==='KeyX'&&!e.metaKey&&!e.ctrlKey)reset()});
setInterval(()=>{v.controls=mode!=='rec'},200);for(const b of document.querySelectorAll('button'))b.addEventListener('click',()=>b.blur())}</script>`
  return freePage().replace('seg/finish?id=${id}', () => "seg/finish?id=${id}${window.resetting ? '&reset=1' : ''}").replace('<button id="bBack">', () => '<button id="bReset">↺ Reset (X)</button>\n  <button id="bBack">').replace('<div id="first"></div>', () => head).replace(/^\s*\$\('first'\)\.innerHTML = .*$/m, '').replace('Close the page when you are done, then: yt voice free trims', 'Pick the next round when you are ready.').replace('</body>', () => `${js}</body>`)
}
const server = await startTokenServer({
  port, idleMinutes: 720,
  async handle(req, res, [id, ...rest], query) {
    if (!id) return send(res, 200, 'text/html; charset=utf-8', `<meta http-equiv="refresh" content="0;url=${rounds[0].id}/">`)
    const r = rounds.find((x) => x.id === id), rec = recs[id], key = rest.filter(Boolean).join('/')
    if (!r) return notFound(res)
    if (req.method === 'GET') {
      if (key === '') return send(res, 200, 'text/html; charset=utf-8', page(r))
      if (key === 'info.json') return json(res, 200, { firstLine: '', picture: r.file, takes: kept(id), rate: RATE })
      if (key === 'picture.mp4') return ready(r) ? serveFile(req, res, path.join(dir, `${r.file}.mp4`), 'video/mp4') : notFound(res)
      const t = /^take\/(seg-\d+\.wav)$/.exec(key)
      if (t && fs.existsSync(path.join(root, id, t[1]))) return serveFile(req, res, path.join(root, id, t[1]), 'audio/wav')
      return notFound(res)
    }
    if (key === 'seg/start') { const o = Number(query.get('offset')); return Number.isFinite(o) && o >= 0 ? json(res, 200, { id: rec.start(o) }) : json(res, 400, { error: 'bad offset' }) }
    if (key === 'seg/append') { const n = Number(query.get('id')); if (!rec.has(n)) { req.resume(); return json(res, 404, { error: 'no open take' }) } req.on('data', (c) => rec.append(n, c)); req.on('end', () => json(res, 200, { ok: true })); return }
    if (key === 'seg/finish') { const before = (read()[id] ?? []).length; await rec.finish(Number(query.get('id'))); const s = read(); if (query.get('reset') && (s[id] ?? []).length > before) { s[id].at(-1).reset = true; write(s) } return json(res, 200, { takes: kept(id) }) }
    return notFound(res)
  },
})
console.log(server.url)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { for (const r of Object.values(recs)) await r.finishAll(); process.exit(0) })
