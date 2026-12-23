import { connect } from './cdp.mjs'; import fs from 'fs';
const c = await connect(); const S='/private/tmp/claude-501/s/215519091912/scratchpad/js'; fs.mkdirSync(S,{recursive:true});
const srcs = await c.ev('[...document.scripts].map((s,i)=>[i,s.src,s.src?"":s.textContent])');
for (const [i,u,t] of srcs) { let b=t; if(u) b = await c.ev(`fetch(${JSON.stringify(u)}).then(r=>r.text())`).catch(async e=>{ console.log('page fetch failed',i,String(e).slice(0,100)); return await (await fetch(u)).text();}); fs.writeFileSync(`${S}/${i}.js`, b); console.log(i,b.length,/snake/i.test(b)); }
c.close();
