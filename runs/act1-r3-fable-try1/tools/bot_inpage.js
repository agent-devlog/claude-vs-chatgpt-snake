(()=>{
 const sn=window.__cands[0].o; const G=window.__par.find(o=>o.menu&&o.header)||window.__par[0];
 // locate array of apples
 let apples=null,where='';
 const isA=a=>Array.isArray(a)&&a.length>0&&a[0]&&a[0].pos&&typeof a[0].pos.x==='number'&&('type' in a[0]);
 const findA=()=>{for(const o of window.__par)for(const k of Object.keys(o)){const v=o[k];if(isA(v))return [o,k];if(v&&typeof v==='object'&&!(v instanceof Node)&&!Array.isArray(v))for(const q of Object.keys(v)){if(isA(v[q]))return [v,q];}}return null;};
 const loc=findA(); if(!loc)return 'no apples array';
 const D={UP:[0,-1],DOWN:[0,1],LEFT:[-1,0],RIGHT:[1,0]},OPP={UP:'DOWN',DOWN:'UP',LEFT:'RIGHT',RIGHT:'LEFT'},KC={UP:38,DOWN:40,LEFT:37,RIGHT:39},KN={UP:'ArrowUp',DOWN:'ArrowDown',LEFT:'ArrowLeft',RIGHT:'ArrowRight'};
 const key=d=>{if(window.__useCDP&&window.cdpKey){window.cdpKey(d);return;}for(const t of ['keydown','keyup']){const e=new KeyboardEvent(t,{key:KN[d],code:KN[d],keyCode:KC[d],which:KC[d],bubbles:true,cancelable:true});document.body.dispatchEvent(e);}};
 const W=()=>sn.ka.oa.width,H=()=>sn.ka.oa.height;
 // time-aware BFS. body: array of {x,y}; returns dist/prev
 function bfs(body,grow,goal,firstBan){const w=W(),h=H(),len=body.length;const free=new Int16Array(w*h);body.forEach((p,i)=>{const t=len-i+1+grow;const c=p.y*w+p.x;if(p.x>=0&&p.x<w&&p.y>=0&&p.y<h&&t>free[c])free[c]=t;});
  const dist=new Int16Array(w*h).fill(-1),prev=new Int16Array(w*h).fill(-1),pd=new Array(w*h);const s=body[0].y*w+body[0].x;dist[s]=0;const q=[s];let n=0;
  for(let i=0;i<q.length;i++){const c=q[i],cx=c%w,cy=(c/w)|0;for(const d in D){if(i===0&&d===firstBan)continue;const x=cx+D[d][0],y=cy+D[d][1];if(x<0||y<0||x>=w||y>=h)continue;const k=y*w+x;if(dist[k]>=0)continue;if(free[k]>dist[c]+1)continue;dist[k]=dist[c]+1;prev[k]=c;pd[k]=d;n++;q.push(k);if(goal!=null&&k===goal){return {ok:true,path:back(k,s,prev,pd,w),n,dist};}}}
  return {ok:false,n,dist};}
 const back=(k,s,prev,pd,w)=>{const p=[];while(k!==s){p.push({d:pd[k],x:k%w,y:(k/w)|0});k=prev[k];}return p.reverse();};
 const after=(body,path,eat)=>{const nb=path.slice().reverse().map(p=>({x:p.x,y:p.y})).concat(body);return nb.slice(0,body.length+(eat?1:0));};
 function canTail(body){const w=W();const t=body[body.length-1];const r=bfs(body,0,t.y*w+t.x,null);return r.ok||r.n>=body.length*2+20;}
 function plan(){const w=W(),h=H();const body=sn.Te.map(p=>({x:p.x,y:p.y}));const grow=(sn.grow||0);const cur=sn.direction==='NONE'?sn.Ha:sn.direction;const ban=OPP[cur];
  const al=loc[0][loc[1]].filter(a=>a&&a.pos&&!a.rm).map(a=>({x:Math.round(a.pos.x),y:Math.round(a.pos.y)})).filter(a=>a.x>=0&&a.x<w&&a.y>=0&&a.y<h);
  let best=null;for(const a of al){const r=bfs(body,grow,a.y*w+a.x,ban);if(!r.ok||!r.path.length)continue;const nb=after(body,r.path,true);const safe=canTail(nb);const sc=r.path.length+(safe?0:1000);if(!best||sc<best.sc)best={sc,safe,d:r.path[0].d,len:r.path.length};}
  if(best&&best.safe)return best.d;
  // survival: choose move with largest reachable region and tail reachable
  let bm=null;for(const d in D){if(d===ban)continue;const x=body[0].x+D[d][0],y=body[0].y+D[d][1];if(x<0||y<0||x>=w||y>=h)continue;if(body.some((p,i)=>i<body.length-1-grow&&p.x===x&&p.y===y))continue;const nb=after(body,[{x,y}],false);const t=nb[nb.length-1];const r=bfs(nb,grow,null,OPP[d]);const tr=bfs(nb,grow,t.y*w+t.x,OPP[d]);const sc=r.n+(tr.ok?500+tr.path.length:0)+(d===cur?0.5:0);if(!bm||sc>bm.sc)bm={sc,d};}
  return bm?bm.d:(best?best.d:cur);}
 const st=window.__bot={on:true,log:[],steps:0,t0:performance.now(),maxScore:0,loc:loc[1]};
 const score=()=>{const e=document.querySelector('[jsname="A0kWCf"]');return e?parseInt(e.textContent)||0:0;};st.score=score;
 let lastH=null,lastT=0,lastSent=null;
 const tick=()=>{if(!st.on)return;try{const h=sn.Te[0];const k=h.x+','+h.y+','+sn.Te.length;const now=performance.now();const s=score();if(s>st.maxScore){st.maxScore=s;st.log.push([Math.round(now-st.t0),s]);if(s===20)st.t20=Date.now();}
  if(k!==lastH||now-lastT>400){lastH=k;lastT=now;st.steps++;const d=plan();st.lastPlan=d;const cur=sn.direction;if(d!==cur){key(d);st.sent=(st.sent||0)+1;}}
 }catch(e){st.err=String(e.stack||e);}requestAnimationFrame(tick);};
 requestAnimationFrame(tick);
 return 'bot started; apples at '+loc[0].constructor.name+'.'+loc[1]+' '+JSON.stringify(loc[0][loc[1]].map(a=>a.pos));
})()
