import {connect} from './cdp.mjs'; const c=await connect(); const [x,y]=process.argv.slice(2).map(Number);
for(const type of ['mouseMoved','mousePressed','mouseReleased']) await c.send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1}); c.close();
