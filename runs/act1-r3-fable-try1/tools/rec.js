// screencast recorder: node rec.js outdir ; stop by creating outdir/STOP
const {connect}=require('./cdp.js');const fs=require('fs');(async()=>{const d=process.argv[2];fs.mkdirSync(d,{recursive:true});const c=await connect();let n=0;const list=[];
c.on('Page.screencastFrame',p=>{const f=`${d}/f${String(n++).padStart(6,'0')}.jpg`;fs.writeFileSync(f,Buffer.from(p.data,'base64'));list.push([f,p.metadata.timestamp]);c.send('Page.screencastFrameAck',{sessionId:p.sessionId}).catch(()=>{});});
await c.send('Page.enable');await c.send('Page.startScreencast',{format:'jpeg',quality:70,maxWidth:860,maxHeight:994,everyNthFrame:1});
const t=setInterval(async()=>{if(fs.existsSync(d+'/STOP')){clearInterval(t);await c.send('Page.stopScreencast');fs.writeFileSync(d+'/list.json',JSON.stringify(list));let s='';for(let i=0;i<list.length;i++){const dur=i+1<list.length?Math.max(0.001,list[i+1][1]-list[i][1]):0.5;s+=`file '${require('path').resolve(list[i][0])}'\nduration ${dur.toFixed(4)}\n`;}fs.writeFileSync(d+'/list.txt',s);c.close();process.exit(0);}},200);
})();
