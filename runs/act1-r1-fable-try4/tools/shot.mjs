import { connect } from './cdp.mjs'; import fs from 'fs';
const c = await connect(); const out = process.argv[2];
const r = await c.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(r.data, 'base64')); console.log(out); c.close();
