let w=new WebSocket('ws://localhost:9222/devtools/page/63E4D701EB03DC92AEEF5F1036872363'),key=process.argv[2],id=0
function send(method,params){w.send(JSON.stringify({id:++id,method,params}))}
w.onopen=()=>{
if(key=='p'){require('fs').appendFileSync('clicks',Date.now()+String.fromCharCode(10));for(let type of ['mousePressed','mouseReleased'])send('Input.dispatchMouseEvent',{type,x:397,y:626,button:'left',clickCount:1})}else if(key){let windowsVirtualKeyCode=+key,keyName=({37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown',13:'Enter',32:' '})[key]
for(let type of ['rawKeyDown','keyUp'])send('Input.dispatchKeyEvent',{type,key:keyName,code:keyName,windowsVirtualKeyCode})}
send('Page.captureScreenshot',{format:'jpeg',quality:75,clip:{x:105,y:171,width:650,height:650,scale:0.15}})}
w.onmessage=e=>{let m=JSON.parse(e.data);if(m.id===id){console.log(m.result.data);w.close()}}
