const {connect}=require('./cdp.js');(async()=>{const c=await connect();
console.log(await c.eval(`(()=>{const sn=window.__cands[0].o;window.__sn=sn;const seen=new Set([sn]);const out=[];
const d=(v,depth)=>{if(v===null||typeof v!=='object')return typeof v==='function'?'fn':typeof v==='string'?JSON.stringify(v.slice(0,24)):String(v);if(v instanceof Node)return v.nodeName;if(typeof v.x==='number'&&typeof v.y==='number'&&Object.keys(v).length<=2)return '('+v.x+','+v.y+')';if(seen.has(v))return '<seen '+(v.constructor&&v.constructor.name)+'>';if(depth<=0)return (Array.isArray(v)?'A'+v.length:'{'+Object.keys(v).slice(0,20).join()+'}');seen.add(v);if(Array.isArray(v))return 'A'+v.length+'['+v.slice(0,6).map(x=>d(x,depth-1)).join(', ')+']';return (v.constructor&&v.constructor.name)+'{'+Object.keys(v).slice(0,60).map(k=>k+':'+d(v[k],depth-1)).join(', ')+'}';};
for(const k of Object.keys(sn)){if(sn[k]&&typeof sn[k]==='object'&&!Array.isArray(sn[k])&&!(typeof sn[k].x==='number'))out.push(k+' => '+d(sn[k],4));}
return out.join('\\n');})()`));
c.close();})();
