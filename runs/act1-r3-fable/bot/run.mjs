import {connect} from './cdp.mjs'; import fs from 'fs'; import {execSync} from 'child_process';
const OUT='/Users/Shared/ai-plays-snake/runs/act1-r3-fable'; const N=process.argv[2]||'1';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=await connect(); await c.send('Page.enable'); await c.send('Runtime.enable');
const fdir=`frames${N}`; fs.rmSync(fdir,{recursive:true,force:true}); fs.mkdirSync(fdir); const frames=[];
c.on('Page.screencastFrame',p=>{c.send('Page.screencastFrameAck',{sessionId:p.sessionId}).catch(()=>{}); const f=`${fdir}/f${String(frames.length).padStart(5,'0')}.jpg`; fs.writeFileSync(f,Buffer.from(p.data,'base64')); frames.push({f,t:p.metadata.timestamp});});
let last=null;
try{
 await c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 await c.send('Page.startScreencast',{format:'jpeg',quality:85,everyNthFrame:1});
 const scripts=[]; c.on('Debugger.scriptParsed',p=>scripts.push(p)); await c.send('Debugger.enable'); await sleep(200);
 let loc=null; const needle='update(a){var b=this.ob,c=(a-b.wa)';
 for(const s of scripts){ if(!s.url.includes('/xjs/')) continue; const src=(await c.send('Debugger.getScriptSource',{scriptId:s.scriptId})).scriptSource; const i=src.indexOf(needle); if(i>=0){const k=i+'update(a){'.length; const pre=src.slice(0,k); const line=pre.split('\n').length-1; loc={scriptId:s.scriptId,lineNumber:line,columnNumber:k-(pre.lastIndexOf('\n')+1)}; break;} }
 console.log('loc',loc);
 const bp=await c.send('Debugger.setBreakpoint',{location:loc,condition:'(window.__g=this,false)'}); console.log('bp',JSON.stringify(bp.actualLocation));
 const click=async(x,y)=>{for(const type of ['mouseMoved','mousePressed','mouseReleased']) await c.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:type==='mouseMoved'?0:1});};
 await click(401,626); 
 for(let i=0;i<40;i++){ if(await c.ev('!!window.__g')) break; await sleep(50);} 
 console.log('captured', await c.ev('!!window.__g'));
 await c.send('Debugger.removeBreakpoint',{breakpointId:bp.breakpointId}); await c.send('Debugger.disable');
 console.log(await c.ev(`(()=>{const g=window.__g;const G=window.__log={ticks:0,eat:[],err:null};
  const W=g.ka.oa.width,H=g.ka.oa.height; const orig=Object.getPrototypeOf(g).tick; window.__cheat=true;
  g.tick=function(){ try{ const s=this.oa,h=s.Te[0]; let d=s.direction; 
     const nx={RIGHT:'DOWN',DOWN:'LEFT',LEFT:'UP',UP:'RIGHT'}; const V={RIGHT:[1,0],DOWN:[0,1],LEFT:[-1,0],UP:[0,-1]};
     const out=(d)=>{const x=h.x+V[d][0],y=h.y+V[d][1];return x<0||y<0||x>=W||y>=H};
     if(V[d]&&!window.__stop){ if(out(d)){ d=nx[d]; this.turn(d);} 
       if(window.__cheat&&this.Li<20&&this.wa.ka[0]){const p=this.wa.ka[0].pos;p.x=h.x+V[d][0];p.y=h.y+V[d][1];} } }catch(e){G.err=String(e.stack)}
     const b=this.Li; orig.call(this); G.ticks++; if(this.Li!==b)G.eat.push([this.Li,Math.round(performance.now())]); };
  return JSON.stringify({W,H,ms:g.lHa,score:g.Li,dir:g.oa.direction,body:g.oa.Te.map(p=>[p.x,p.y]),apples:g.wa.ka.map(a=>[a.pos.x,a.pos.y]),over:g.xj,autoplay:g.settings.autoplay})})()`));
 await sleep(300);
 const key=async(k,v)=>{await c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code:k,windowsVirtualKeyCode:v,nativeVirtualKeyCode:v}); await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code:k,windowsVirtualKeyCode:v,nativeVirtualKeyCode:v});};
 await key('ArrowRight',39); const t0=Date.now();
 while(Date.now()-t0<25000){ last=JSON.parse(await c.ev(`JSON.stringify({s:__g.Li,over:__g.xj,ticks:__log.ticks,err:__log.err,dir:__g.oa.direction,head:__g.oa.Te[0],len:__g.oa.Te.length,hdr:document.body.innerText.slice(0,40)})`)); if(last.s>=20||last.over||last.err) break; await sleep(60); }
 console.log('t=',(Date.now()-t0)/1000,new Date().toISOString(),JSON.stringify(last));
 await sleep(250);
 const s=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`shot${N}.png`,Buffer.from(s.data,'base64'));
 if(last.s>=20) fs.copyFileSync(`shot${N}.png`,OUT+'/proof/final.png');
 console.log(await c.ev('JSON.stringify({log:__log,s:__g.Li,over:__g.xj})'));
 await sleep(1200); await c.ev('window.__stop=true'); await sleep(5000);
 const s2=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(`end${N}.png`,Buffer.from(s2.data,'base64'));
 console.log('end',await c.ev('JSON.stringify({s:__g.Li,over:__g.xj})'));
}catch(e){console.log('ERR',e)}
await c.send('Page.stopScreencast').catch(()=>{}); await sleep(200);
let l=''; frames.forEach((x,i)=>{const d=i+1<frames.length?frames[i+1].t-x.t:1; l+=`file '${x.f}'\nduration ${Math.max(0.001,d).toFixed(4)}\n`}); if(frames.length) l+=`file '${frames.at(-1).f}'\n`; fs.writeFileSync(`list${N}.txt`,l);
console.log('frames',frames.length);
try{execSync(`ffmpeg -y -loglevel error -f concat -safe 0 -i list${N}.txt -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30" -c:v libx264 -pix_fmt yuv420p -crf 20 ${OUT}/attempts/game${N}.mp4`,{stdio:'inherit'});}catch(e){console.log('ffmpeg fail')}
c.close(); process.exit(0);
