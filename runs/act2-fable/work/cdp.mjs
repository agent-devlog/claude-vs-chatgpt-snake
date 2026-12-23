export async function connect(){
  const list=await (await fetch('http://localhost:9222/json')).json();
  const t=list.find(x=>x.type==='page'&&x.url.includes('snake'));
  const ws=new WebSocket(t.webSocketDebuggerUrl);
  await new Promise(r=>ws.onopen=r);
  let id=0;const p=new Map();const h=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const q=p.get(m.id);p.delete(m.id);m.error?q[1](new Error(JSON.stringify(m.error))):q[0](m.result)}else{const f=h.get(m.method);f&&f(m.params)}};
  return {send:(method,params={})=>new Promise((a,b)=>{const i=++id;p.set(i,[a,b]);ws.send(JSON.stringify({id:i,method,params}))}),on:(m,f)=>h.set(m,f),close:()=>ws.close()};
}
