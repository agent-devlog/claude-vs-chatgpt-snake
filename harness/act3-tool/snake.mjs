// The helper both AIs get. It presses the ONE key it is given and shows the board, read from the pixels on screen.
// It never chooses, suggests, delays or repeats a move.
import fs from 'node:fs';
const what = process.argv[2] || 'look', STATE = new URL('./.snake-last.json', import.meta.url);
const KEYS = { u: ['ArrowUp', 38, 'UP'], d: ['ArrowDown', 40, 'DOWN'], l: ['ArrowLeft', 37, 'LEFT'], r: ['ArrowRight', 39, 'RIGHT'] };
if (!KEYS[what] && !['look', 'play'].includes(what) || process.argv.length > 3) { console.log('usage: ./snake play | u | d | l | r | look   (one at a time)'); process.exit(1); }
const called = Date.now(), port = process.env.SNAKE_PORT || 9222;
const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page' && /snake/.test(t.url));
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const wait = {}; ws.onmessage = m => { const d = JSON.parse(m.data); wait[d.id]?.(d.result); };
const send = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const page = async e => (await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true })).result?.value;
if (KEYS[what]) { const [key, code] = KEYS[what]; for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); }
if (what === 'play') {
  const at = await page(`(()=>{const e=document.querySelector('[aria-label=Play]');if(!e||!e.checkVisibility({opacityProperty:true,visibilityProperty:true}))return null;const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  if (at) { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 }); await new Promise(r => setTimeout(r, 900)); }
}
// no walls: the view follows the snake, so the field's checker pattern is what moves. Two looks 60 ms apart give the direction.
const S = await page(`(async()=>{
  const c=document.querySelector('canvas'), z=c.width/650, W=24, H=21, P=Math.PI;
  const look=()=>{ const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0,ex=0,ey=0,p=[0,0],q=[0,0],red=[];
    for(let y=1;y<579;y+=3)for(let x=1;x<649;x+=3){const k=((y*z|0)*c.width+(x*z|0))*4,R=d[k],G=d[k+1],B=d[k+2];
      if(R>225&&G>225&&B>225){if(Math.abs(x-325)<75&&Math.abs(y-290)<75){n++;ex+=x;ey+=y}}
      else if(G>195&&R>150&&R<185&&B<110){const f=R>=166?1:-1,u=P*(x-y)/25,v=P*(x+y)/25;p[0]+=f*Math.cos(u);p[1]-=f*Math.sin(u);q[0]+=f*Math.cos(v);q[1]-=f*Math.sin(v)}
      else if(R>190&&G<110)red.push([x,y])}
    return {d,n,ex:ex/n,ey:ey/n,al:Math.atan2(p[1],p[0]),be:Math.atan2(q[1],q[0])-P,red} };
  const A=look(); await new Promise(r=>setTimeout(r,60)); const E=look(), d=E.d, w=v=>Math.atan2(Math.sin(v),Math.cos(v));
  const BLINK=E.n<4;   // the snake blinks: without its eyes, the middle of the view is its head
  const m25=v=>((v%25)+25)%25, df=-E.al*25/P, sm=-E.be*25/P, ox=m25((sm+df)/2), oy=m25((sm-df)/2);   // where the squares start
  const da=w(E.al-A.al), db=w(E.be-A.be), dx=(da+db)/2/P, dy=(db-da)/2/P;                              // the snake's own move, in squares
  const gx=ox>12.5?ox:ox+25, gy=oy>15?oy:oy+25, cells=[];
  for(let r=0;r<H;r++){let s='';for(let i=0;i<W;i++){let b=0,t=0;for(let u=4;u<25;u+=4)for(let v=4;v<25;v+=4){const X=gx+i*25+u,Y=gy+r*25+v;if(X>=649||Y>=579)continue;const k=((Y*z|0)*c.width+(X*z|0))*4;t++;if(d[k+2]>120&&d[k+2]>d[k+1]+25)b++}s+=b>t*.35?'o':'.'}cells.push(s)}
  // the apple is the square with the most red in it (the snake's tongue is red too, but thin)
  const mod=(v,m)=>((v%m)+m)%m, C={}; for(const [x,y] of E.red){if(x<25||x>=625||y<27||y>=552)continue;const k=Math.floor(mod(x-gx,600)/25)+','+Math.floor(mod(y-gy,525)/25);C[k]=(C[k]||0)+1}
  const top=Object.entries(C).sort((p,q)=>q[1]-p[1])[0], apple=top&&top[1]>=12?top[0].split(',').map(Number):null;
  const play=document.querySelector('[aria-label=Play]');
  const nums=[...document.querySelectorAll('div')].filter(x=>!x.children.length&&/^\\d+$/.test(x.textContent)&&x.offsetWidth).map(x=>+x.textContent);
  return {n:E.n,x:((BLINK?325:E.ex)-gx)/25,y:((BLINK?290:E.ey)-gy)/25,blink:BLINK,dx,dy,cells,apple,over:!!(play&&play.checkVisibility({opacityProperty:true,visibilityProperty:true})),nums}})()`);
ws.close();
const score = S.nums[0] ?? 0, best = S.nums[1] ?? score;
if (S.over) { console.log(`NO GAME RUNNING. Last score ${score}, best ${best}. "./snake play" sets up a game, then your first arrow key starts it (not left).`); fs.rmSync(STATE, { force: true }); process.exit(0); }
const still = Math.hypot(S.dx, S.dy) < 0.06, going = still ? 'NOT MOVING YET' : Math.abs(S.dx) > Math.abs(S.dy) ? (S.dx > 0 ? 'RIGHT' : 'LEFT') : (S.dy > 0 ? 'DOWN' : 'UP');
// the eyes sit a little behind the nose
const f = S.blink ? [0, 0] : { RIGHT: [.35, 0], LEFT: [-.35, 0], UP: [0, -.35], DOWN: [0, .35] }[going] || [.35, 0];
const hx = (Math.floor(S.x + f[0]) + 24) % 24, hy = (Math.floor(S.y + f[1]) + 21) % 21;
const rows = S.cells.map(r => [...r]); if (S.apple) rows[S.apple[1]][S.apple[0]] = 'A'; rows[hy][hx] = 'H';
rows.forEach(r => console.log(r.join('')));
const away = (a, b, m, plus, minus) => { const k = ((b - a) % m + m) % m; return k === 0 ? 'same ' + (m === 24 ? 'column' : 'row') : `${k} ${plus} or ${m - k} ${minus}`; };
console.log(`${KEYS[what] ? 'pressed ' + KEYS[what][2] + '. ' : ''}head H, ${still ? "not moving yet" : "moving " + going}. score ${score}`);
if (S.apple) console.log(`apple A: ${away(hx, S.apple[0], 24, 'right', 'left')}, ${away(hy, S.apple[1], 21, 'down', 'up')}`);
let last = null; try { last = JSON.parse(fs.readFileSync(STATE)); } catch {}
if (last && !still) { const s = (called - last) / 1000; if (s < 60) console.log(`your last answer took ${s.toFixed(1)} s: the snake moved ${Math.round(s * 5.55)} squares meanwhile`); }
fs.writeFileSync(STATE, JSON.stringify(Date.now())); process.exit(0);
