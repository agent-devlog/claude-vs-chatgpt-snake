// Record the page with CDP screencast -> mp4. Usage: node rec.mjs out.mp4 stopfile tmpdir
import { connect } from './cdp.mjs'; import fs from 'fs'; import { spawnSync } from 'child_process';
const [out, stop, tmp] = process.argv.slice(2);
fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true }); fs.rmSync(stop, { force: true });
const c = await connect(); const fr = []; let n = 0;
c.on('Page.screencastFrame', async p => {
  c.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
  const f = `${tmp}/f${String(n++).padStart(6, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(p.data, 'base64')); fr.push({ f, t: p.metadata.timestamp });
});
await c.send('Page.enable');
await c.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 860, maxHeight: 994, everyNthFrame: 2 });
console.log('recording', new Date().toISOString());
while (!fs.existsSync(stop)) await new Promise(r => setTimeout(r, 100));
const end = Date.now() / 1000;
await c.send('Page.stopScreencast'); c.close();
let txt = 'ffconcat version 1.0\n';
fr.forEach((x, i) => { const nx = i + 1 < fr.length ? fr[i + 1].t : end; txt += `file '${x.f}'\nduration ${Math.max(0.001, nx - x.t).toFixed(4)}\n`; });
if (fr.length) txt += `file '${fr.at(-1).f}'\n`;
fs.writeFileSync(`${tmp}/list.txt`, txt);
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${tmp}/list.txt`, '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { encoding: 'utf8' });
console.log('frames', fr.length, 'ffmpeg', r.status, r.stderr, out, fs.existsSync(out) && fs.statSync(out).size);
