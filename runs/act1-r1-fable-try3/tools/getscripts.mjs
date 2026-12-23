import { connect } from './cdp.mjs'; import fs from 'fs';
const out = process.argv[2]; const c = await connect();
const urls = await c.evalJs('[...document.scripts].map(s=>s.src).filter(Boolean)');
for (let i = 0; i < urls.length; i++) { const t = await (await fetch(urls[i])).text(); fs.writeFileSync(`${out}/script${i}.js`, t); console.log(i, t.length, (t.match(/snake/gi)||[]).length); }
c.close();
