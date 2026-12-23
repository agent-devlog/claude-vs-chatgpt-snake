export async function conn(){
 const l=await (await fetch('http://localhost:9222/json')).json();
 const t=l.find(x=>x.type==='page'&&x.url.includes('snake'));
 const ws=new WebSocket(t.webSocketDebuggerUrl);
 await new Promise(r=>ws.onopen=r);
 let id=0;const p={};
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(p[d.id]){p[d.id](d.result||d);delete p[d.id]}};
 const s=(method,params={})=>new Promise(r=>{p[++id]=r;ws.send(JSON.stringify({id,method,params}))});
 return {s,ws,ev:async e=>(await s('Runtime.evaluate',{expression:e,returnByValue:true})).result?.value};
}
