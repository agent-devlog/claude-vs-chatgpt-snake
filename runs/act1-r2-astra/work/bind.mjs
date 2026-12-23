import {send,events,ws,ev} from './cdp.mjs'
await send('Debugger.enable')
let {result}=await send('Runtime.evaluate',{expression:'snake.setCustomTheme'})
await send('Debugger.setBreakpointOnFunctionCall',{objectId:result.objectId})
events['Debugger.paused']=async e=>{
 console.log(await send('Debugger.evaluateOnCallFrame',{callFrameId:e.callFrames[0].callFrameId,expression:'window.g=this; Object.keys(g)',returnByValue:true}))
 await send('Debugger.resume')
}
await ev('setTimeout(()=>snake.setCustomTheme("#"),10)');await new Promise(r=>setTimeout(r,300))
console.log(await ev('window.describeG=o=>Object.entries(o).map(([k,v])=>k+"="+(typeof v=="object"&&v?v.constructor?.name+"("+Object.keys(v).slice(0,8)+")":String(v).slice(0,30))).join("  "); describeG(g)+"\\n"+describeG(g.oa)'))
ws.close()
