import fs from 'node:fs'
let target=(await (await fetch("http://127.0.0.1:9222/json/list")).json()).find(x=>x.type=='page'&&x.url.includes('fbx=snake_arcade&hl=en'))
export let ws=new WebSocket(target.webSocketDebuggerUrl)
let id=0,pending={}
export let events={}
ws.onmessage=e=>{let o=JSON.parse(e.data); if(o.id){pending[o.id](o.result??o.error);delete pending[o.id]} else events[o.method]?.(o.params)}
await new Promise(r=>ws.onopen=r)
export function send(method,params={}){return new Promise(r=>{pending[++id]=r; ws.send(JSON.stringify({id,method,params}))})}
export async function ev(expression){let res=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});return res.exceptionDetails?.exception?.description??res.result?.value}
export async function shot(file='proof/final.png'){fs.writeFileSync(file,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).data,'base64'))}
if(process.argv[1].endsWith('/cdp.mjs')){console.log(await ev(process.argv[2]));ws.close()}
