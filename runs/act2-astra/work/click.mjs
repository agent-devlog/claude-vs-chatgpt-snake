import {click,shot,ws} from './cdp.mjs'
await click(+process.argv[2],+process.argv[3]); await new Promise(r=>setTimeout(r,350)); await shot("screen.png");ws.close()
