// Record a game (CDP screencast -> mp4) while the given start action runs. usage: node play.mjs <name> <mode> [stopScore]
import { connect } from './cdp.mjs'; import fs from 'fs'; import { execFileSync } from 'child_process';
const name = process.argv[2], mode = process.argv[3] || 'robot', stopScore = +(process.argv[4] || 20);
const ROOT = '/Users/Shared/ai-plays-snake/runs/act1-r1-fable';
const FR = `/private/tmp/claude-501/s/215519091912/scratchpad/frames_${name}`; fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const c = await connect(); const frames = []; const log = (...a) => { const l = new Date().toISOString() + ' ' + a.join(' '); console.log(l); fs.appendFileSync(`${ROOT}/attempts/${name}.log`, l + '\n'); };
await c.send('Page.enable'); await c.send('Page.bringToFront');
c.on('Page.screencastFrame', p => { const f = `${FR}/${String(frames.length).padStart(6, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(p.data, 'base64')); frames.push({ f, t: p.metadata.timestamp }); c.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {}); });
await c.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 860, maxHeight: 993, everyNthFrame: 1 });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const click = async (x, y) => { await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); };
const shot = async f => { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); };
await sleep(400);
if (mode === 'robot') { log('clicking the built-in autopilot (robot) button'); await click(556, 626); }
if (mode === 'finish') { await sleep(1500); log('pressing Escape to end the running game'); for (const type of ['rawKeyDown', 'keyUp']) await c.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); }
const state = () => c.ev('document.body.innerText.replace(/\\n+/g,"|").slice(0,160)');
let last = null, best = 0, t0 = Date.now(), reached = 0, lastChange = Date.now();
while (Date.now() - t0 < 240000) {
  const s = await state(); const n = parseInt(s);
  if (s !== last) { log('t=' + ((Date.now() - t0) / 1000).toFixed(1) + 's', s); last = s; lastChange = Date.now(); }
  if (n > best) best = n;
  if (n >= stopScore && !reached) { reached = Date.now(); await shot(`${ROOT}/proof/final.png`); log('REACHED', n, 'screenshot saved to proof/final.png'); }
  if (reached && Date.now() - reached > 5000) break;
  if (Date.now() - lastChange > 45000) { log('no change for 45s, stopping'); break; }
  if (/Play\|/.test(s) && Date.now() - t0 > 4000) { log('menu is visible: game over'); await sleep(1500); break; }
  await sleep(120);
}
await shot(`${ROOT}/attempts/${name}_end.png`);
await c.send('Page.stopScreencast'); await sleep(200); log('best', best, 'frames', frames.length); c.close();
let txt = ''; for (let i = 0; i < frames.length; i++) { const d = i + 1 < frames.length ? frames[i + 1].t - frames[i].t : 0.5; txt += `file '${frames[i].f}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`; } txt += `file '${frames.at(-1).f}'\n`;
fs.writeFileSync(`${FR}/list.txt`, txt);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${FR}/list.txt`, '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', `${ROOT}/attempts/${name}.mp4`]);
log('video saved');
