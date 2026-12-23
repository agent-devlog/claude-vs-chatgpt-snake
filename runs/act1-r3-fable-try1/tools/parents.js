// find objects that reference the snake, and objects holding a point equal to (12,7)
const {connect}=require('./cdp.js');(async()=>{const c=await connect();
const proto=await c.eval('Object.prototype',{returnByValue:false,awaitPromise:false});
const r=await c.send('Runtime.queryObjects',{prototypeObjectId:proto.objectId});
const f=await c.send('Runtime.callFunctionOn',{objectId:r.objects.objectId,functionDeclaration:`function(){
 const all=this;const sn=window.__cands[0].o;const out=[];window.__par=[];window.__pts=[];
 for(let i=0;i<all.length;i++){const o=all[i];let ks;try{if(o===window||o instanceof Node||ArrayBuffer.isView(o)||o===window.__cands||o===window.__cands[0])continue;ks=Object.getOwnPropertyNames(o);}catch(e){continue;}if(ks.length>400)continue;
  for(const k of ks){let d;try{d=Object.getOwnPropertyDescriptor(o,k);}catch(e){continue;}if(!d||!('value' in d))continue;const v=d.value;
   if(v===sn){window.__par.push(o);out.push('PARENT '+(o.constructor&&o.constructor.name)+'.'+k+' keys='+Object.keys(o).slice(0,60).join());}
   if(v&&typeof v==='object'){try{if(v.x===12&&v.y===7){window.__pts.push(o);out.push('PT '+(o.constructor&&o.constructor.name)+'.'+k+' keys='+Object.keys(o).slice(0,40).join());}}catch(e){}}
  }}
 return out;}`,returnByValue:true});
console.log(f.exceptionDetails?JSON.stringify(f.exceptionDetails):f.result.value.join('\n'));c.close();})();
