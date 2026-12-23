// usage: node k.mjs [key]  -> presses the one key (if given), then saves a screenshot
import fs from 'fs';
const t0=Date.now();
const ws=new WebSocket('ws://localhost:9222/devtools/page/241B1FDC78D2A6BE8B5E4ACBC8F692FE');
let id=0;const p={};
const s=(m,q={})=>new Promise(r=>{p[++id]=r;ws.send(JSON.stringify({id,method:m,params:q}))});
ws.onmessage=e=>{const d=JSON.parse(e.data);p[d.id]?.(d.result||d)};
await new Promise(r=>ws.onopen=r);
const K={u:['ArrowUp',38],d:['ArrowDown',40],l:['ArrowLeft',37],r:['ArrowRight',39],e:['Enter',13]}[process.argv[2]];
if(K){const b={key:K[0],code:K[0],windowsVirtualKeyCode:K[1]};await s('Input.dispatchKeyEvent',{type:'rawKeyDown',...b});await s('Input.dispatchKeyEvent',{type:'keyUp',...b});}
if(process.argv[2]=='c'){const b={x:+process.argv[3],y:+process.argv[4],button:'left',clickCount:1};await s('Input.dispatchMouseEvent',{type:'mousePressed',...b});await s('Input.dispatchMouseEvent',{type:'mouseReleased',...b});}

const T=Date.now();
// read-only view of the board: classify the pixels of each square
const ex=`(()=>{const c=document.querySelector('canvas');const g=document.createElement('canvas');g.width=1300;g.height=1160;const x=g.getContext('2d');x.drawImage(c,0,0);const d=x.getImageData(0,0,1300,1160).data;const C=50,ox=50,oy=55;let o='   0123456789abcdefghijklmn\\n';for(let r=0;r<21;r++){let l=String(r).padStart(2)+' ';for(let q=0;q<24;q++){let b=0,w=0,a=0,n=0;for(let i=6;i<C-6;i+=5)for(let j=6;j<C-6;j+=5){const k=((oy+r*C+i|0)*1300+(ox+q*C+j|0))*4;const R=d[k],G=d[k+1],B=d[k+2];n++;if(R>225&&G>225&&B>225)w++;else if(B>G+30&&B>R+30)b++;else if(R>G+70)a++;}l+=w>=3&&b>n*.15?'H':b>n*.3?'#':a>n*.15?'A':'.'}o+=l+'\\n'}return o+[...document.querySelectorAll('div')].filter(e=>!e.children.length&&/^\\d+$/.test(e.textContent)).map(e=>e.textContent).join(' ')})()`;
const i=await s('Runtime.evaluate',{returnByValue:true,expression:ex});
console.log(i.result.value??JSON.stringify(i),(T/1000%1000).toFixed(1));
if(process.argv[2]=='shot'){const r=await s('Page.captureScreenshot',{format:'jpeg',quality:60});fs.writeFileSync('s.jpg',Buffer.from(r.data,'base64'));}
process.exit();
