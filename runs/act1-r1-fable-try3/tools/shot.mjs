import { connect } from './cdp.mjs'; import fs from 'fs';
const c = await connect();
const r = await c.send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(process.argv[2], Buffer.from(r.data, 'base64')); c.close();
