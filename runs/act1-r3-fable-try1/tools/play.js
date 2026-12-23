const {connect}=require('./cdp.js');const fs=require('fs');(async()=>{const c=await connect();
const KC={UP:38,DOWN:40,LEFT:37,RIGHT:39},KN={UP:'ArrowUp',DOWN:'ArrowDown',LEFT:'ArrowLeft',RIGHT:'ArrowRight'};
await c.send('Runtime.enable');await c.send('Runtime.addBinding',{name:'cdpKey'});
c.on('Runtime.bindingCalled',async p=>{if(p.name!=='cdpKey')return;const d=p.payload;const b={key:KN[d],code:KN[d],windowsVirtualKeyCode:KC[d],nativeVirtualKeyCode:KC[d]};c.send('Input.dispatchKeyEvent',{type:'rawKeyDown',...b});c.send('Input.dispatchKeyEvent',{type:'keyUp',...b});});
await c.send('Emulation.setFocusEmulationEnabled',{enabled:true});
console.log(await c.eval(fs.readFileSync(__dirname+'/bot_inpage.js','utf8')));
const target=+(process.argv[2]||20);let got=false;const t0=Date.now();let lastSteps=-1,still=0;
while(true){await new Promise(r=>setTimeout(r,250));
 const s=await c.eval(`({score:__bot.score(),steps:__bot.steps,err:__bot.err,dir:__sn.direction,head:__sn.Te[0],len:__sn.Te.length,plan:__bot.lastPlan,sent:__bot.sent,t20:__bot.t20,play:(()=>{const e=document.querySelector('[jsname="NSjDf"]');const r=e&&e.getBoundingClientRect();return r&&r.width>0&&getComputedStyle(e).visibility!=='hidden'?[r.x,r.y]:null})()})`);
 const el=Date.now()-t0;
 if(el%1000<260)console.log(el,JSON.stringify(s));
 if(el>700&&el<1500&&s.dir==='NONE'){await c.eval('window.__useCDP=true');console.log('switch to CDP keys');}
 if(s.score>=target&&!got){got=true;const r=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(__dirname+'/../proof/final.png',Buffer.from(r.data,'base64'));console.log('REACHED',s.score,new Date().toString(),'t20',s.t20&&new Date(s.t20).toString(),JSON.stringify(await c.eval('__bot.log')));break;}
 if(s.play&&el>3000){console.log('game over?',JSON.stringify(s));break;}
 if(el>120000)break;}
c.close();process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
