const {connect}=require('./cdp.js');const fs=require('fs');(async()=>{const c=await connect();
const before=await c.eval('({score:__bot.score(),len:__sn.Te.length,maxScore:__bot.maxScore,err:__bot.err})');console.log('before',JSON.stringify(before));
await c.eval('__bot.on=false');await new Promise(r=>setTimeout(r,4500));
console.log('after',JSON.stringify(await c.eval(`({score:__bot.score(),len:__sn.Te.length,log:__bot.log,head:__sn.Te[0],dir:__sn.direction,panel:[...document.querySelectorAll('[jsname="LOtDEe"],[jsname="Vp6PHf"],[jsname="E5ziSe"],[jsname="A0kWCf"]')].map(e=>[e.getAttribute('jsname'),e.textContent])})`)));
const r=await c.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(__dirname+'/../proof/game1-end.png',Buffer.from(r.data,'base64'));c.close();process.exit(0);})();
