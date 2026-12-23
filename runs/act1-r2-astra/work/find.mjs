import {send,ws,ev} from './cdp.mjs'
const props=async ({objectId})=>send('Runtime.getProperties',{objectId,ownProperties:true})
let fn=(await send('Runtime.evaluate',{expression:'snake.setCustomTheme'})).result
let scopes=await props((await props(fn)).internalProperties.find(x=>x.name=='[[Scopes]]').value)
let p=await props(scopes.result[1].value)
console.log(p.result.filter(x=>x.value?.description?.includes('setCustomTheme')).map(x=>[x.name,x.value.description.slice(0,500)]))
let d=(await props(scopes.result[0].value)).result[0].value
console.log(await send('Runtime.callFunctionOn',{objectId:d.objectId,functionDeclaration:'function(){window.dd=this;return this.map(x=>x?.constructor?.name).join()}'}))
console.log(await ev('window.describeG=o=>Object.entries(o).map(([k,v])=>k+"="+(typeof v=="object"&&v?v.constructor?.name+"("+Object.keys(v).slice(0,8)+")":String(v).slice(0,30))).join("  "); describeG(g)+"\\n"+describeG(g.oa)'))
ws.close()
