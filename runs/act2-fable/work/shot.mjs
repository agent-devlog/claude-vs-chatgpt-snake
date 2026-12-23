import {connect} from './cdp.mjs';import fs from 'fs';
const c=await connect();
const r=await c.send('Page.captureScreenshot',{format:'png'});
fs.writeFileSync(process.argv[2],Buffer.from(r.data,'base64'));
const e=await c.send('Runtime.evaluate',{expression:`JSON.stringify({w:innerWidth,h:innerHeight,dpr:devicePixelRatio,vis:document.visibilityState,canv:[...document.querySelectorAll('canvas')].map(c=>{const r=c.getBoundingClientRect();return [c.className,c.width,c.height,r.x,r.y,r.width,r.height]}),scripts:[...document.scripts].map(s=>s.src||('inline '+s.textContent.length)),frames:document.querySelectorAll('iframe').length,html:document.body.innerText.slice(0,500)})`,returnByValue:true});
console.log(e.result.value);c.close();
