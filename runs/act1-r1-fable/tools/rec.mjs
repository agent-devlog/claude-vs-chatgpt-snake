// usage: node rec.mjs name ; stops when file attempts/.stop-name appears
import {connect} from './cdp.mjs'; import fs from 'fs'; import {execFileSync} from 'child_process';
const name=process.argv[2]; const dir=`${process.cwd()}/tools/tmp/frames-${name}/`; fs.mkdirSync(dir,{recursive:true});
const c=await connect(); let n=0; const T=[];
c.on(async m=>{ if(m.method==='Page.screencastFrame'){ const f=String(n++).padStart(6,'0')+'.jpg'; fs.writeFileSync(dir+f,Buffer.from(m.params.data,'base64')); T.push([f,m.params.metadata.timestamp]); c.send('Page.screencastFrameAck',{sessionId:m.params.sessionId}).catch(()=>{}); }});
await c.send('Page.startScreencast',{format:'jpeg',quality:70,maxWidth:860,maxHeight:994,everyNthFrame:2});
const stop=`attempts/.stop-${name}`; while(!fs.existsSync(stop)) await new Promise(r=>setTimeout(r,100));
await c.send('Page.stopScreencast'); c.close(); fs.unlinkSync(stop);
let s=''; T.forEach(([f,t],i)=>{ s+=`file '${dir+f}'\nduration ${(i<T.length-1?Math.max(0.001,T[i+1][1]-t):0.5).toFixed(4)}\n`}); s+=`file '${dir+T[T.length-1][0]}'\n`; fs.writeFileSync(dir+'list.txt',s);
execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-safe','0','-i',dir+'list.txt','-vf','fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p',`attempts/${name}.mp4`]);
console.log('saved',name,T.length);
