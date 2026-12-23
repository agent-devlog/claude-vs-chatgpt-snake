import fs from 'node:fs';
const page=(await (await fetch("http://localhost:9222/json/list")).json()).find(p=>p.url.includes('fbx=snake_arcade&hl=en'))
export const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise(r=>ws.onopen=r)
let id=0, pending={}
export const send=(method,params={})=>new Promise((r,j)=>{pending[++id]=[r,j];ws.send(JSON.stringify({id,method,params}))})
ws.onmessage=({data})=>{let m=JSON.parse(data);if(m.id){let [r,j]=pending[m.id];delete pending[m.id];m.error?j(m.error):r(m.result)}}
export const ev=async expression=>{let {result,exceptionDetails}=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(exceptionDetails)throw exceptionDetails;return result.value}
export const shot=async path=>fs.writeFileSync(path,Buffer.from((await send('Page.captureScreenshot')).data,'base64'))
export async function key(dir){let key='Arrow'+dir, k={key,code:key,windowsVirtualKeyCode:{Up:38,Down:40,Left:37,Right:39}[dir]};await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...k});await send('Input.dispatchKeyEvent',{type:'keyUp',...k})}
export async function click(x,y){for(let type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1})}
if(process.argv[1].endsWith('cdp.mjs')){console.log(await ev(process.argv[2]||'([innerWidth,innerHeight,devicePixelRatio,document.body.innerText,Array.from(document.querySelectorAll("canvas"),c=>[c.width,c.height,c.getBoundingClientRect().toJSON()])])'));if(process.argv[3])await shot(process.argv[3]);ws.close()}
