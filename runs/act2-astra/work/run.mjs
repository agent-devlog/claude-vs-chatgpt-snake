import {ev,key,shot,ws} from './cdp.mjs'
const dirs=[1,32,-1,-32], keys=['Right','Down','Left','Up']
const pos=p=>[p%32,p>>5],valid=p=>p>=0&&p%32<17&&p>>5<15
let body=[227,226,225,224],dir=1,apples=new Set(),score=0
function choose(){
let seen=new Set(body), queue=[[body[0],0]]
for(let [p,f] of queue){
for(let d of [dir,...dirs]){
let n=p+d;if(!valid(n)||seen.has(n))continue
seen.add(n)
if(apples.has(n))return f||d
queue.push([n,f||d])
}}
return queue.at(-1)[1]
}
let delay=ms=>new Promise(r=>setTimeout(r,ms))
await ev(`window.readBoard=(()=>{let c=document.querySelector('canvas'),g=c.getContext('2d'),t=document.createElement('canvas');t.width=325;t.height=290;let a=t.getContext('2d',{willReadFrequently:true});return (x,y)=>{let b=g.getImageData(x,y,1,1).data,s=Number(document.querySelector('.HIonyd').innerText);if(b[2]<160||b[0]>140)return [s,null];a.drawImage(c,0,0,325,290);let p=a.getImageData(0,0,325,290).data,food=[];for(let j=0;j<15;j++)for(let i=0;i<17;i++){let k=4*(Math.floor((82+i*71)/4)+325*Math.floor((83+j*71)/4));if(p[k]>185&&p[k+1]<120&&p[k+2]<75)food.push(j*32+i)}return [s,food]}})();true`)
let last=Date.now(),start=last
await key('Right')
while(Date.now()-start<45000){
 const next=body[0]+dir,[x,y]=pos(next)
 if(!valid(next))break
 const [s,f]=await ev('readBoard('+(82+x*71+(dir%32)*15)+','+(83+y*71+Math.trunc(dir/32)*15)+')')
 if(s>=20){console.log('SUCCESS',s);await shot("proof/final.png");break}
 if(Date.now()-last>600){console.log('stuck',s,next);await shot("stuck.png");break}
 if(!f){await delay(6);continue}
 const dt=Date.now()-last;last=Date.now()
 body.unshift(next);if(apples.has(next))score++;score=Math.max(score,s);body.length=Math.min(body.length,score+4)
 apples=new Set(f.filter(n=>!body.includes(n)))
 const d=choose()
 if(d!==dir)await key(keys[dirs.indexOf(d)])
 console.log(dt,x,y,s,score,keys[dirs.indexOf(d)],f.join(','))
 dir=d
}
console.log(await ev('document.body.innerText'));ws.close()
