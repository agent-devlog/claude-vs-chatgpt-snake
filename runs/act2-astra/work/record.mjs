import {ws,send} from './cdp.mjs'
import fs from 'node:fs'
const dir='frames'+process.argv[2]; fs.mkdirSync(dir)
let i=0,t=0,last
ws.addEventListener('message',e=>{
const {method,params:p}=JSON.parse(e.data)
if(method!=='Page.screencastFrame')return
send('Page.screencastFrameAck',{sessionId:p.sessionId})
if(p.metadata.timestamp-t<.04)return
if(t)fs.appendFileSync(dir+'/list', 'duration '+(p.metadata.timestamp-t)+'\n')
t=p.metadata.timestamp
last='img'+i+++'.jpg';fs.writeFileSync(dir+'/'+last,Buffer.from(p.data,'base64'));fs.appendFileSync(dir+'/list',"file '"+last+"'\n")
})
await send('Page.startScreencast',{format:"jpeg",quality:86,maxWidth:900,maxHeight:1050,everyNthFrame:2})
fs.writeFileSync(dir+'/pid',String(process.pid))
process.on("SIGINT",async()=>{await send("Page.stopScreencast");fs.appendFileSync(dir+'/list',"duration 0.5\nfile '"+last+"'\n");ws.close()})
