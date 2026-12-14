require('../game/runtime/cloud-config.js').enabled=true // Mock cloud in this test process only
const assert=require('node:assert/strict')
const make=require('../game/runtime/local-entry')
const stub=()=>{},ctx=new Proxy({measureText:s=>({width:s.length*12}),createLinearGradient:()=>({addColorStop:stub})},{get:(o,k)=>o[k]||stub})
async function run(){
for(const dims of [[320,568,60,4],[375,667,65,4],[390,844,89,34],[430,932,101,34],[412,915,80,28],[768,1024,77,20]]){
 for(const mode of ['return','deny','accept','offline','native-deny','release','noCloud']){
  let calls=0,opened=false,session,keys=[]
  const native={createImage:()=>({}),createUserInfoButton(){throw Error('不应索取资料')},
   getAccountInfoSync:()=>({miniProgram:{envVersion:mode==='release'?'release':'develop'}}),
   getPrivacySetting({success}){success({needAuthorization:mode!=='return'})},
   requirePrivacyAuthorize(o){if(mode==='native-deny')o.fail();else o.success()},
   getStorageSync(k){keys.push(k);return k.includes('policy')&&mode==='return'?true:null},
   setStorageSync(k){keys.push(k)},removeStorageSync(k){keys.push(k)},
   cloud:mode==='noCloud'?undefined:{init:stub,async callFunction({data}){
     calls++;assert.deepEqual(data,{read:true})
     if(mode==='offline')throw Error('network')
     return {result:{account:'demo',version:3,snapshot:{save:{coins:1551},order:{title:'既有单'}}}}
   }}
  }
  const ui=require('../game/runtime/ui')({native},{invalidate:stub},ctx)
  ui.size(...dims)
  const entry=ui.entry=make(native,stub,c=>{opened=true;session=c})
  const pg={name:'home',data:{},scroll:{}}
  function draw(){
    ui.draw(pg)
    for(const h of ui.hits)assert(h.x>=0&&h.y>=0&&h.y+h.h<=ui.B+1&&h.x+h.w<=391,'点击区域越界 '+dims)
    return ui.hits.filter(h=>typeof h.action==='function')
  }
  if(mode!=='return'){
    assert.equal(draw().length,5)
    await draw()[1].action()
    await draw()[0].action()
    assert.equal(calls,0)
    await draw()[mode==='deny'?3:4].action()
  }
  await new Promise(ok=>setTimeout(ok,mode==='offline'?550:5))
  if(mode==='deny'||mode==='native-deny'){
    assert(keys.every(k=>k.includes('policy'))&&!opened&&!calls)
    continue
  }
  if(mode==='offline'){
    assert.equal(calls,2);await draw()[0].action();await draw()[1].action()
  }
  assert.equal(draw().length,1)
  await draw()[0].action()
  assert(!entry.open&&opened)
  if(['release','noCloud','offline'].includes(mode)){
    assert.equal(session,null);if(mode!=='offline')assert.equal(calls,0)
  }else{
    assert.equal(calls,1);assert.equal(session.current().order.title,'既有单');session.close()
  }
 }
}
console.log('PASS 6 sizes × 7 entry paths')
}
run().catch(error=>{console.error(error);process.exitCode=1})
