import {connect} from './cdp.mjs';
const c=await connect();
const e=await c.send('Runtime.evaluate',{expression:process.argv[2],returnByValue:true,awaitPromise:true});
console.log(typeof e.result.value==='string'?e.result.value:JSON.stringify(e.result.value??e));c.close();
