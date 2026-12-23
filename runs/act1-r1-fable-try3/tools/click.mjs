// Real mouse click on an element by CSS selector
import { connect } from './cdp.mjs'; const c = await connect();
const p = await c.evalJs(`(()=>{const e=document.querySelector(${JSON.stringify(process.argv[2])});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await c.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
console.log('clicked', p); c.close();
