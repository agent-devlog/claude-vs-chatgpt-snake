import {connect} from './cdp.mjs'; import fs from 'fs';
const c=await connect(); const S=[]; c.on(m=>{if(m.method==='Debugger.scriptParsed')S.push(m.params)});
await c.send('Debugger.enable'); await new Promise(r=>setTimeout(r,500));
const out='tools/tmp/js/'; fs.mkdirSync(out,{recursive:true});
for(const s of S){ if(s.url.startsWith('chrome-extension'))continue; const r=await c.send('Debugger.getScriptSource',{scriptId:s.scriptId}); fs.writeFileSync(out+s.scriptId+'.js',r.scriptSource); console.log(s.scriptId,r.scriptSource.length,s.url.slice(0,150)); }
await c.send('Debugger.disable'); c.close();
