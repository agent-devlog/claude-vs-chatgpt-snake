import { connect } from './cdp.mjs'; import fs from 'fs';
const c = await connect(); let e = process.argv[2]; if (e === '-f') e = fs.readFileSync(process.argv[3], 'utf8');
const v = await c.ev(e); console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1)); c.close();
