/* 只使用内存和合成订单。验证云端确认延迟、再次点击、取消冲突处理及旧缓存。 */
require('./cloud-build.cjs')
const assert=require('node:assert/strict')
const connect=require('../game/runtime/cloud-sync')
const rules=require('../build/cloud-test/rules')
const {RECIPE}=require('../build/cloud-test/core/recipe')
const db=new Map()
const handle=require('../build/cloud-test/service')({...rules,
 transaction:(account,fn)=>fn(structuredClone(db.get(account)),next=>db.set(account,structuredClone(next)))})
const quiet=()=>{}
const point=(current,progress)=>({phase:'yolkMix',stirRatio:progress,currentKey:'eggs',eggsLeft:0,
 order:current.order,recipe:RECIPE.map(i=>({...i,poured:i.target,confirmed:true}))})
function phone(id){
 const disk=new Map()
 const device={id,disk,confirm:false,calls:0,initiations:0,cloud:{
  init(){device.initiations++},
  async callFunction({data}){
   device.calls++
   if(device.offline)throw Error('offline')
   const result=await handle({subject:device.id},structuredClone(data))
   if(device.hold&&!data.read)await new Promise(resolve=>{device.release=resolve})
   return {result}
  }},
  getStorageSync(k){return structuredClone(disk.get(k))},
  setStorageSync(k,v){assert(k.startsWith('cake-preview15:'));disk.set(k,structuredClone(v))},
  showModal(m){m.success?.({confirm:device.confirm})},showToast:quiet}
 return device
}
async function run(){
 const A=phone('shop'),B=phone('shop')
 A.offline=true
 await assert.rejects(connect(A,quiet),e=>e.entryCode==='READ')
 A.offline=false
 const a=await connect(A,quiet)
 assert.equal(A.initiations,1)
 assert.equal(A.calls,3)
 await new Promise(resolve=>a.begin({},resolve))
 a.savePoint(point(a.current(),.12),a.current().save)
 a.savePoint(point(a.current(),.31),a.current().save)
 A.hold=true
 const pending=a.flush()
 await new Promise(resolve=>setImmediate(resolve))
 assert(A.release)
 a.savePoint(point(a.current(),.46),a.current().save)
 a.savePoint(point(a.current(),.64),a.current().save)
 A.hold=false;A.release()
 await pending
 assert.equal(db.get('shop').snapshot.checkpoint.stirRatio,.64)
 const b=await connect(B,quiet)
 assert.equal(b.current().checkpoint.stirRatio,.64)
 B.offline=true
 b.savePoint(point(b.current(),.71),b.current().save)
 await b.flush()
 assert.match(b.label(),/暂存/)
 a.savePoint(point(a.current(),.85),a.current().save)
 await a.flush()
 B.offline=false
 await b.flush()
 assert.match(b.label(),/冲突/)
 b.close()
 const cached=structuredClone(B.disk)
 await assert.rejects(connect(B,quiet),/保留本机记录/)
 assert.deepEqual(cached,B.disk)
 B.confirm=true
 const resolved=await connect(B,quiet)
 assert.equal(resolved.current().checkpoint.stirRatio,.85)
 const backup=[...B.disk.entries()].find(([k])=>k.includes('/backup/'))
 assert.equal(backup[1].local.checkpoint.stirRatio,.71)
 resolved.close()
 const key='cake-preview15:cloud-v1/shop'
 const wrapped=B.disk.get(key)
 B.disk.set(key,JSON.stringify(wrapped))
 const resumed=await connect(B,quiet)
 assert.equal(resumed.current().checkpoint.stirRatio,.85)
 B.id='other'
 await resumed.refreshHome(()=>assert.fail('wrong account'))
 assert.match(resumed.label(),/暂停/)
 assert.equal(db.has('other'),false)
 resumed.close();a.close()
 console.log('PASS manual retry, in-flight checkpoint, offline conflict, cancel, backup, serialized cache, account switch')
}
run().catch(e=>{console.error(e);process.exitCode=1})
