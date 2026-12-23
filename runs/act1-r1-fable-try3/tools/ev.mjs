import { connect } from './cdp.mjs'; import fs from 'fs';
const c = await connect();
const src = process.argv[2] === '-f' ? fs.readFileSync(process.argv[3], 'utf8') : process.argv[2];
try { const v = await c.evalJs(src); console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1)); } catch (e) { console.log('ERR', e.message); }
c.close();
