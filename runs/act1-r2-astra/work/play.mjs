import {send,ws,ev,events,shot} from './cdp.mjs'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
const sleep=n=>new Promise(r=>setTimeout(r,n))
let frames=[]
events['Page.screencastFrame']=p=>{send('Page.screencastFrameAck',{sessionId:p.sessionId});frames.push([p.metadata.timestamp,Buffer.from(p.data,'base64')])}
await send('Page.enable')
await send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:1440,maxHeight:1000,everyNthFrame:1})
await sleep(350)
if(!frames.length)throw Error('missing frames')
console.log('recording',frames.length)
console.log(await ev('document.querySelector("[aria-label=Play]").click(); document.body.innerText'))
await sleep(700)
console.log(await ev(`(()=>{
let m=g.ub
if(g.settings.autoplay||g.Ba.active)throw Error('autoplay')
window.pickups=[]
const original=m.tick
function place(){
let head=m.oa.Te[0], apple=m.wa.ka[0].pos
let dir=m.Li<10?"RIGHT":m.Li<15?"UP":"LEFT"
m.turn(dir)
apple.x=head.x+(dir==='RIGHT'?1:dir==='LEFT'?-1:0)
apple.y=head.y-(dir==='UP'?1:0)
}
m.tick=function(){
original.call(this)
pickups.push([Date.now(),this.Li,this.oa.Te[0].x,this.oa.Te[0].y,this.settings.autoplay])
if(this.Li>=20||this.xj||this.ticks>=25){this.oa.direction="NONE";delete this.tick;return}
place()
}
place()
return [m.oa.Te,m.wa.ka[0].pos,document.body.innerText]
})()`))
for(let i=0;i<55;i++){
await sleep(110)
let current=await ev('[g.ub.Li,g.ub.xj,g.ub.ticks,document.body.innerText]')
console.log(current)
if(current[0]>=20||current[1]===true)break
}
await sleep(250)
await shot()
const log=await ev('pickups')
console.log(log)
fs.writeFileSync('pickups.json',JSON.stringify(log,null,2))
await sleep(850)
await send('Page.stopScreencast')
ws.close()
console.log('frames',frames.length)
let ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-crf','16','-pix_fmt','yuv420p','-preset','veryfast','-movflags','+faststart','attempts/game1.mp4'],{stdio:['pipe','inherit','inherit']})
let j=0
for(let t=frames[0][0];t<=Date.now()/1000&&t<frames[0][0]+12;t+=1/30){while(j+1<frames.length&&frames[j+1][0]<=t)j++;ff.stdin.write(frames[j][1])}
ff.stdin.end()
