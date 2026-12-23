(() => {
 if (window.__ctl) window.__ctl.stop();
 const C=document.querySelector('canvas.cer0Bd');
 const W=17,H=15,S=8,ox=47,oy=48,cs=71;
 const t=document.createElement('canvas');t.width=(W+2)*S;t.height=(H+2)*S;
 const x=t.getContext('2d',{willReadFrequently:true});x.imageSmoothingEnabled=false;
 let d,run=true,log=[];
 const DIRS={R:[1,0],L:[-1,0],U:[0,-1],D:[0,1]},OPP={R:'L',L:'R',U:'D',D:'U'};
 const K=(c,r)=>r*W+c, inb=(c,r)=>c>=0&&r>=0&&c<W&&r<H;
 const grab=()=>{x.clearRect(0,0,(W+2)*S,(H+2)*S);x.drawImage(C,0,0,C.width,C.height,(cs-ox)*S/cs,(cs-oy)*S/cs,C.width*S/cs,C.height*S/cs);d=x.getImageData(0,0,(W+2)*S,(H+2)*S).data;};
 const px=(c,r,i,j)=>{const k=(((r+1)*S+j)*(W+2)*S+((c+1)*S+i))*4;return [d[k],d[k+1],d[k+2]]};
 const snk=p=>p[2]>=p[1]-20&&p[2]>=p[0]-20, blue=p=>p[2]>140&&p[2]>p[0]+60&&p[2]>p[1]+40, red=p=>p[0]>190&&p[1]<120&&p[2]<90;
 const score=()=>+document.querySelector('.HIonyd').textContent;
 let miss=0,late=false,body=[[3,7],[2,7],[1,7]],dir='R',next='R',started=false,tTick=0,sent=false,hadApple=false,apple=null,grow=0,ticks=0,last=-1;
 const findApple=()=>{const occ=new Set(body.map(b=>K(...b)));for(let r=0;r<H;r++)for(let c=0;c<W;c++){if(occ.has(K(c,r)))continue;let n=0;for(const i of[3,4])for(const j of[3,4])if(red(px(c,r,i,j)))n++;if(n>=3)return[c,r];}return null;};
 // time at which cells become free
 const freeAt=(b,g)=>{const m=new Map();b.forEach((q,i)=>{const v=b.length-i+g+1;const k=K(...q);m.set(k,Math.max(m.get(k)||0,v))});return m;};
 const bfs=(b,g,dd,goal)=>{const f=freeAt(b,g);const s=b[0];const seen=new Map([[K(...s),null]]);let q=[[s[0],s[1],dd,0,null]];
  for(let h=0;h<q.length;h++){const n=q[h];if(goal(n[0],n[1])&&n[3]>0){const p=[];let z=n;while(z[4]){p.unshift(z);z=z[4];}return p;}
   const order=[n[2],...'RLUD'.replace(n[2],'')];for(const D of order){if(D===OPP[n[2]])continue;const c=n[0]+DIRS[D][0],r=n[1]+DIRS[D][1];if(!inb(c,r))continue;const k=K(c,r);if(seen.has(k))continue;if((f.get(k)||0)>n[3]+1)continue;seen.set(k,1);q.push([c,r,D,n[3]+1,n]);}}
  return null;};
 const area=(b,g,dd)=>{const f=freeAt(b,g);const s=b[0];const seen=new Set([K(...s)]);let q=[[s[0],s[1],dd,0]];for(let h=0;h<q.length;h++){const n=q[h];for(const D of 'RLUD'){if(h===0&&D===OPP[dd])continue;const c=n[0]+DIRS[D][0],r=n[1]+DIRS[D][1];if(!inb(c,r))continue;const k=K(c,r);if(seen.has(k)||(f.get(k)||0)>n[3]+1)continue;seen.add(k);q.push([c,r,D,n[3]+1]);}}return q.length-1;};
 const step=(b,c,r,g)=>{const n=[[c,r],...b];if(!g)n.pop();return n;};
 const plan=()=>{
  if(apple){const p=bfs(body,grow,dir,(c,r)=>c===apple[0]&&r===apple[1]);
   if(p){let b=body,g=grow;for(const n of p){b=step(b,n[0],n[1],g);g=0;}if(area(b,1,p[p.length-1][2])>=Math.min(120,b.length*3))return p[0][2];}}
  let best=null;const f=freeAt(body,grow);const [hc,hr]=body[0];
  for(const D of 'RLUD'){if(D===OPP[dir])continue;const c=hc+DIRS[D][0],r=hr+DIRS[D][1];if(!inb(c,r)||(f.get(K(c,r))||0)>1)continue;
   const a=area(step(body,c,r,grow),0,D);let runl=0,cc=c,rr=r;while(inb(cc,rr)&&!f.has(K(cc,rr))&&runl<6){runl++;cc+=DIRS[D][0];rr+=DIRS[D][1];}
   const v=Math.min(a,150)*10+runl*2+(D===dir&&runl>=3?9:0);if(!best||v>best[0])best=[v,D];}
  return best?best[1]:dir;};
 const entered=(now)=>{const[hc,hr]=body[0];const D=next;const c=hc+2*DIRS[D][0],r=hr+2*DIRS[D][1];const dt=now-tTick;if(dt<60)return false;if(dt>(ticks?138:400)){miss++;late=true;return true;}if(body.slice(0,-1).some(b=>b[0]===c&&b[1]===r))return dt>133;let n=0;
  for(let l=2;l<6;l++){const i=D==='R'?1:D==='L'?S-2:l,j=D==='D'?1:D==='U'?S-2:l;if(snk(px(c,r,i,j)))n++;}if(n>=3)miss=0;return n>=3;};
 const eyes=()=>{let n=0,a=0,b=0;for(let r=0;r<H;r++)for(let c=0;c<W;c++)for(let j=0;j<S;j++)for(let i=0;i<S;i++){const q=px(c,r,i,j);if(q[0]>215&&q[1]>215&&q[2]>215){n++;a+=c+(i+.5)/S;b+=r+(j+.5)/S;}}return n>1?[Math.floor(a/n),Math.floor(b/n)]:null;};
 const key=D=>{window.__key(JSON.stringify({k:D}));};
 const decide=()=>{next=plan();if(next!==dir){key(next);sent=true;}};
 const f=()=>{if(!run)return;requestAnimationFrame(f);const now=performance.now();grab();const g1=performance.now();
  const s=score();if(s!==last){last=s;window.__key(JSON.stringify({score:s,t:now}));}
  if(!started)return;
  const e=entered(now)?next:null;
  if(e){const[hc,hr]=body[0];const c=hc+DIRS[e][0],r=hr+DIRS[e][1];const ate=apple&&apple[0]===c&&apple[1]===r;
   body.unshift([c,r]);if(grow>0)grow--;else body.pop();if(ate)grow++;
   if(e!==next)log.push(['MISTURN',now|0,next,e]);
   dir=e;const dt=now-tTick;tTick=late?tTick+134:now;late=false;const E=eyes();if(E&&E[0]===c&&E[1]===r)miss=0;if(E&&(E[0]!==c||E[1]!==r)&&Math.abs(E[0]-c)+Math.abs(E[1]-r)<=2){log.push(['RESYNC',c,r,E.join(',')]);body[0]=E;}sent=false;ticks++;apple=findApple();hadApple=!!apple;decide();
   log.push([now|0,dt|0,c,r,e,next,apple&&apple.join(','),s,(g1-now).toFixed(1),(performance.now()-g1).toFixed(1)]);}
  else{if(!hadApple&&!sent){apple=findApple();if(apple){hadApple=true;if(now-tTick<45)decide();}}
   if(0){}}
  if(miss>=25){const b=document.querySelector('.FL0z2d.qnnIm');const R=b.getBoundingClientRect();if(1){run=false;window.__key(JSON.stringify({over:1,score:score()}));}}
 };
 window.__ctl={start(){grab();apple=findApple();started=true;tTick=performance.now();hadApple=!!apple;next=plan();next='R';key(next);log.push(['START',apple&&apple.join(','),next]);},stop(){run=false;},log:()=>JSON.stringify(log),state:()=>JSON.stringify({body,dir,next,apple,ticks,started})};
 requestAnimationFrame(f);return 'ok';
})()
