// presses the ONE key given (or none) and prints what the board looks like now
import {conn} from './lib.mjs';
const K={u:['ArrowUp',38],d:['ArrowDown',40],l:['ArrowLeft',37],r:['ArrowRight',39]}[process.argv[2]];
const c=await conn();
if(process.argv[2]==='play'){const [x,y]=JSON.parse(await c.ev(`(()=>{const e=[...document.querySelectorAll('*')].filter(e=>e.children.length==0&&/^Play/.test(e.textContent.trim())&&e.getBoundingClientRect().width>0)[0].getBoundingClientRect();return JSON.stringify([e.x+e.width/2,e.y+e.height/2])})()`));
 for(const type of ['mousePressed','mouseReleased'])await c.s('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});await new Promise(r=>setTimeout(r,900));}
if(K){const p={key:K[0],code:K[0],windowsVirtualKeyCode:K[1],nativeVirtualKeyCode:K[1]};await c.s('Input.dispatchKeyEvent',{type:'rawKeyDown',...p});await c.s('Input.dispatchKeyEvent',{type:'keyUp',...p});}
console.log(await c.ev(`(()=>{const cv=document.querySelector('canvas.cer0Bd'),g=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data,W=cv.width;let o='   012345678901234567890123\\n',hx=0,hy=0,n=0,A='';
for(let r=0;r<21;r++){let s=String(r).padStart(2)+' ';for(let q=0;q<24;q++){let b=0,e=0;for(let i=5;i<50;i+=5)for(let j=5;j<50;j+=5){const X=50+q*50+i,Y=55+r*50+j,k=(Y*W+X)*4,R=g[k],G=g[k+1],B=g[k+2];if(R>225&&G>225&&B>225){n++;hx+=X;hy+=Y}else if(B>140&&B>G+25)b++;else if(R>190&&G<110)e++}
if(e>15)A=q+','+r;s+=e>15?'A':b>28?'o':b>10?'+':'.'}o+=s+'\\n'}
return o+'head '+((hx/n-50)/50-.5).toFixed(1)+','+((hy/n-55)/50-.5).toFixed(1)+'  apple '+A+'  score '+document.body.innerText.split('\\n').slice(0,2).join('/')+' t='+(Date.now()/1000%1000).toFixed(1)})()`));
c.ws.close();
