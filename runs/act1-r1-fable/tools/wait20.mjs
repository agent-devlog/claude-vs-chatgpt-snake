import {connect} from './cdp.mjs'; import fs from 'fs';
const c=await connect(); const t0=Date.now(); const start=+fs.readFileSync('.start','utf8'); let last='';
while(Date.now()-t0<100000){ const s=await c.ev("document.body.innerText.slice(0,60).replace(/\\n/g,'|')"); const el=(Date.now()/1000-start).toFixed(1);
 if(s!==last){console.log(el+'s',s); last=s;}
 if(parseInt(s)>=20){ const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync('proof/final.png',Buffer.from(r.data,'base64')); console.log('GOT 20 at',el); break;}
 if(/Play/.test(s)){console.log('menu visible');break;}
 await new Promise(r=>setTimeout(r,60)); }
c.close();
