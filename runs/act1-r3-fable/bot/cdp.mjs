export async function connect(){
  const list = await (await fetch('http://localhost:9222/json')).json();
  const t = list.find(x=>x.type==='page' && x.url.includes('snake_arcade'));
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let id=0; const pend=new Map(); const handlers={};
  ws.onmessage=(m)=>{const d=JSON.parse(m.data); if(d.id){const p=pend.get(d.id);pend.delete(d.id); d.error?p.j(new Error(JSON.stringify(d.error))):p.r(d.result);} else {(handlers[d.method]||[]).forEach(h=>h(d.params));}};
  const send=(method,params={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{r,j});ws.send(JSON.stringify({id:i,method,params}))});
  const on=(m,h)=>{(handlers[m] ||= []).push(h)};
  const ev=async(expression)=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0,800)); return r.result.value;};
  return {ws,send,on,ev,close:()=>ws.close()};
}
