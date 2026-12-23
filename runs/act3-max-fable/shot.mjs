import {conn} from './lib.mjs';import fs from 'fs';
const c=await conn();
console.log(await c.ev(`JSON.stringify({dpr:devicePixelRatio,w:innerWidth,h:innerHeight,f:document.hasFocus(),vis:document.visibilityState,c:[...document.querySelectorAll('canvas')].map(x=>{const r=x.getBoundingClientRect();return [x.className,x.width,x.height,r.x,r.y,r.width,r.height]}),t:document.body.innerText.slice(0,300)})`));
const r=await c.s('Page.captureScreenshot',{format:'jpeg',quality:60});
fs.writeFileSync('s.jpg',Buffer.from(r.data,'base64'));c.ws.close();
