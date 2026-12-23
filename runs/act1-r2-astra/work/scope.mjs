import {send,ws,ev} from './cdp.mjs'
const props=async ({objectId})=>send('Runtime.getProperties',{objectId,ownProperties:true})
let fn=(await send('Runtime.evaluate',{expression:'snake.setCustomTheme'})).result
let scopes=await props((await props(fn)).internalProperties.find(x=>x.name=='[[Scopes]]').value)
for(let s of scopes.result.slice(0,3)){
let p=await props(s.value)
console.log(s.value.description,p.result.slice(0,10).map(x=>[x.name,x.value?.description?.slice(0,60)]))
for(let v of p.result.slice(0,10))if(v.value?.objectId&&v.value?.type==='object')console.log(await send('Runtime.callFunctionOn',{objectId:v.value.objectId,functionDeclaration:'function(){if(this.oa&&this.settings)window.g=this;return Object.keys(this).slice(0,10).join()}'}))
}
ws.close()
