const http=require('http');
async function connect(){
  const list=await (await fetch('http://localhost:9222/json')).json();
  const t=list.find(x=>x.type==='page'&&x.url.includes('snake_arcade'))||list.find(x=>x.type==='page');
  const ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
  let id=0;const p=new Map();const h={};
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const q=p.get(m.id);p.delete(m.id);if(m.error)q[1](new Error(JSON.stringify(m.error)));else q[0](m.result);}else{(h[m.method]||[]).forEach(f=>f(m.params));}};
  const c={send:(method,params={})=>new Promise((r,j)=>{const i=++id;p.set(i,[r,j]);ws.send(JSON.stringify({id:i,method,params}));}),on:(m,f)=>{(h[m]=h[m]||[]).push(f);},close:()=>ws.close()};
  c.eval=async(expr,opt={})=>{const r=await c.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true,...opt});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails.exception||r.exceptionDetails));return opt.returnByValue===false?r.result:r.result.value;};
  return c;
}
module.exports={connect};
