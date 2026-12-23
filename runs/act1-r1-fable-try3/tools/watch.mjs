// Log the game's counter; at target save a screenshot. Usage: node watch.mjs target out.png [maxSeconds]
import { connect } from './cdp.mjs'; import fs from 'fs';
const [target, out, max = '90'] = process.argv.slice(2); const c = await connect(); const t0 = Date.now(); let last = null;
while (Date.now() - t0 < max * 1000) {
  const v = await c.evalJs('({s:document.querySelector("[jsname=A0kWCf]").textContent,over:getComputedStyle(document.querySelector("[jsname=XRjYde]")).visibility==="visible"})');
  if (v.s !== last) { console.log(new Date().toISOString(), 'counter', v.s); last = v.s; }
  if (+v.s >= +target) { const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(r.data, 'base64')); console.log('REACHED', v.s, 'saved', out, new Date().toISOString()); break; }
  if (v.over) { console.log('GAME OVER at', v.s); break; }
  await new Promise(r => setTimeout(r, 60));
}
c.close();
