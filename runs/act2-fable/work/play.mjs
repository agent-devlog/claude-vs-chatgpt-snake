import {connect} from './cdp.mjs';import fs from 'fs';import {execFileSync} from 'child_process';
const n=process.argv[2],TARGET=+(process.argv[3]||20);const dir=`work/game${n}`;fs.mkdirSync(dir,{recursive:true});
const c=await connect();const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const KEY={R:['ArrowRight',39],L:['ArrowLeft',37],U:['ArrowUp',38],D:['ArrowDown',40]};
const ev=async e=>(await c.send('Runtime.evaluate',{expression:e,returnByValue:true})).result.value;
const shot=async f=>{const r=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(f,Buffer.from(r.data,'base64'));};
let done,hit20=0,maxs=0;const over=new Promise(r=>done=r);
await c.send('Runtime.enable');await c.send('Page.enable');
try{await c.send('Runtime.removeBinding',{name:'__key'});}catch{}
await c.send('Runtime.addBinding',{name:'__key'});
c.on('Runtime.bindingCalled',p=>{const m=JSON.parse(p.payload);
 if(m.k){const[k,v]=KEY[m.k];const a={key:k,code:k,windowsVirtualKeyCode:v,nativeVirtualKeyCode:v};c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',...a});c.send('Input.dispatchKeyEvent',{type:'keyUp',...a});}
 if('score' in m&&!m.over){maxs=Math.max(maxs,m.score);console.log(new Date().toISOString(),'score',m.score);if(m.score>=TARGET&&!hit20){hit20=Date.now();shot('proof/final.png').then(()=>console.log('proof saved'));}}
 if(m.over){console.log('OVER',m.score);done();}});
const frames=[];
c.on('Page.screencastFrame',p=>{const f=`${dir}/f${String(frames.length).padStart(5,'0')}.jpg`;fs.writeFile(f,Buffer.from(p.data,'base64'),()=>{});frames.push([f,p.metadata.timestamp]);c.send('Page.screencastFrameAck',{sessionId:p.sessionId});});
await c.send('Page.startScreencast',{format:'jpeg',quality:60,maxWidth:860,maxHeight:994,everyNthFrame:2});
await sleep(150);
const b=JSON.parse(await ev(`JSON.stringify((r=>[r.x+r.width/2,r.y+r.height/2,r.width])(document.querySelector('.FL0z2d.qnnIm').getBoundingClientRect()))`));
console.log('play btn',b);
for(const type of['mouseMoved','mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,x:b[0],y:b[1],button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1});
await sleep(900);await shot(`${dir}/start.png`);
console.log(await ev(fs.readFileSync('work/page.js','utf8')));await sleep(80);
await ev('__ctl.start()');
await Promise.race([over,sleep(+(process.argv[4]||150)*1000)]);
fs.writeFileSync(`${dir}/log.json`,await ev('__ctl.log()'));fs.writeFileSync(`${dir}/state.json`,await ev('__ctl.state()'));
await sleep(700);await shot(`${dir}/end.png`);await c.send('Page.stopScreencast');await ev('__ctl.stop()');
console.log('max score',maxs,'frames',frames.length);c.close();
let L='ffconcat version 1.0\n';frames.forEach((f,i)=>{const dt=i+1<frames.length?Math.max(0.001,frames[i+1][1]-f[1]):0.5;L+=`file ${f[0].split('/').pop()}\nduration ${dt.toFixed(4)}\n`;});
fs.writeFileSync(`${dir}/list.txt`,L);await sleep(200);
execFileSync('ffmpeg',['-y','-loglevel','error','-f','concat','-i',`${dir}/list.txt`,'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','23',`attempts/game${n}_score${maxs}.mp4`]);
console.log('video saved');process.exit(0);
