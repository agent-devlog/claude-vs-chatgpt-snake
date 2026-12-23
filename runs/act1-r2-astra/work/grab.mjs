import {send,ws,ev} from './cdp.mjs'
let prototypeObjectId=(await send('Runtime.evaluate',{expression:'Object.prototype'})).result.objectId
let {objects}=await send('Runtime.queryObjects',{prototypeObjectId})
console.log(objects)
console.log(await send('Runtime.callFunctionOn',{objectId:objects.objectId,functionDeclaration:'function(){window.gg=this.filter(x=>{try{return Object.hasOwn(x,"settings")&&Object.hasOwn(x,"menu")}catch{return false}});window.g=gg[0];return gg.length}'}))
console.log(await ev('describeG(g)+"\\n"+describeG(g.oa)'))
ws.close()
