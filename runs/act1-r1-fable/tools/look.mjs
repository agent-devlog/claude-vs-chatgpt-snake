import {connect} from './cdp.mjs'; import fs from 'fs';
const c=await connect();
const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(process.argv[2]||'tools/tmp/s.png',Buffer.from(r.data,'base64'));
if(process.argv[3]) console.log(JSON.stringify(await c.ev(process.argv[3])));
c.close();
