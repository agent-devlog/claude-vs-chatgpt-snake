const {connect}=require('./cdp.js');(async()=>{const c=await connect();
const proto=await c.eval('Object.prototype',{returnByValue:false,awaitPromise:false});
const t0=Date.now();
const r=await c.send('Runtime.queryObjects',{prototypeObjectId:proto.objectId});
console.log('query',Date.now()-t0,JSON.stringify(r.objects.description));
// find arrays/objects of interest
const f=await c.send('Runtime.callFunctionOn',{objectId:r.objects.objectId,functionDeclaration:`function(){
 const all=this; const isPt=o=>o&&typeof o==='object'&&typeof o.x==='number'&&typeof o.y==='number';
 window.__cands=[];
 for(let i=0;i<all.length;i++){const o=all[i];let ks;try{if(o===window||o instanceof Node||Array.isArray(o)||ArrayBuffer.isView(o))continue;ks=Object.getOwnPropertyNames(o);}catch(e){continue;}
  if(ks.length>400)continue;
  for(const k of ks){let d;try{d=Object.getOwnPropertyDescriptor(o,k);}catch(e){continue;}if(!d||!('value' in d))continue;const v=d.value;
   if(Array.isArray(v)&&v.length>=2&&v.length<300&&isPt(v[0])&&isPt(v[1])){window.__cands.push({o,k});break;}
  }}
 const desc=v=>{try{if(v===null||typeof v!=='object')return typeof v==='function'?'fn':typeof v==='string'?v.slice(0,30):v;if(Array.isArray(v))return 'A'+v.length+':'+JSON.stringify(v.slice(0,4),(k,x)=>(x&&typeof x==='object'&&k!==''&&!isPt(x)&&!Array.isArray(x))?'{'+Object.keys(x).slice(0,12).join()+'}':x)?.slice(0,200);if(isPt(v))return '('+v.x+','+v.y+')';if(v instanceof Node)return v.nodeName;return '{'+Object.keys(v).slice(0,25).join()+'}';}catch(e){return 'ERR'}};
 return {n:all.length,c:window.__cands.map(({o,k})=>({k,ctor:o.constructor&&o.constructor.name,props:Object.fromEntries(Object.keys(o).slice(0,80).map(q=>[q,desc(o[q])]))}))};
}`,returnByValue:true});
if(f.exceptionDetails)console.log(JSON.stringify(f.exceptionDetails));
const v=f.result.value;console.log(v.n,v.c.length);for(const q of v.c)console.log(JSON.stringify(q).slice(0,3500));
c.close();})();
