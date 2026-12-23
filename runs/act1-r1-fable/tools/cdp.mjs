export async function connect(){
  const l = await (await fetch('http://localhost:9222/json')).json();
  const p = l.find(x=>x.type==='page' && x.url.includes('snake_arcade'));
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let id=0; const pend=new Map(); const hs=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){const p=pend.get(m.id);pend.delete(m.id); if(p){m.error?p[1](new Error(JSON.stringify(m.error))):p[0](m.result)}} else hs.forEach(h=>h(m));};
  const send=(method,params={})=>new Promise((r,j)=>{const i=++id;pend.set(i,[r,j]);ws.send(JSON.stringify({id:i,method,params}))});
  const ev=async(expression,o={})=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,...o}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0,800)); return r.result.value};
  return {ws,send,ev,on:h=>hs.push(h),close:()=>ws.close()};
}
