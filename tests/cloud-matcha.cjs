const assert=require('node:assert/strict')
const root='../build/cloud-check/cloudfunctions/cakeSaveTest/'
const rules=require(root+'rules'),{RECIPE}=require(root+'core/recipe')
const {createOrder}=require(root+'core/orders')
const connect=require('../game/runtime/cloud-sync')
const orderRandom=[.11,.1,.26,0]
let snapshot=rules.initial()
Object.assign(snapshot.save,{level:2,coins:1240,completedOrders:1,totalCakes:1,totalScore:100,ratingCount:1,starterRewardClaimed:true,bestScore:100})
snapshot.order=createOrder(snapshot.save,()=>orderRandom.shift())
assert.equal(snapshot.order.title,'抹茶椰香蛋糕')
assert.equal(snapshot.order.decorations[0].key,'plaque')
for(const key of ['matcha','coconut'])snapshot=rules.apply(snapshot,{kind:'buy',key})
const cp={kind:'checkpoint',phase:'coatPipe',recipe:RECIPE.map(row=>({...row,poured:row.target,confirmed:true})),creamLayers:{fill1:'white',fill2:'white'},fruitLayers:[{coconut:43,matcha:21},{coconut:25,matcha:43}],eggsLeft:0,sliceCount:2,turnSpeed:20}
snapshot=rules.apply(snapshot,cp)
assert.equal(snapshot.save.coins,1070)
for(const coat of rules.creamKeys){
 const result=rules.apply(snapshot,{...cp,phase:'coatSpread',creamLayers:{...cp.creamLayers,coat}})
 assert.equal(result.checkpoint.creamLayers.coat,coat)
}
assert.throws(()=>rules.apply(snapshot,{...cp,creamLayers:{coat:'unknown'}}),/无效/)
const write={...cp,phase:'write',coatCoverage:96,creamLayers:{...cp.creamLayers,coat:'matcha'}}
const actions=[{...write,phase:'coatSpread'},{...write,phase:'deco'},{kind:'buy',key:'plaque'},write,
 {kind:'finish',defoam:29,rosettes:4,decorationCounts:{plaque:1},wish:snapshot.order.wish}]
const queue=actions.map((action,i)=>({action,id:'demo-'+(21+i)}))
let record={snapshot,version:23,recent:[]},calls=0,reads=0
const handle=require(root+'service')({...rules,transaction:(id,fn)=>fn(structuredClone(record),r=>record=structuredClone(r))})
const subject='example',disk=new Map()
const phone={getStorageSync:k=>disk.get(k),setStorageSync:(k,v)=>disk.set(k,v),cloud:{init(){},async callFunction({data}){
 calls++
 if(data.read)reads++
 return {result:await handle({subject},data)}
}}}
async function run(){
 const local=actions.reduce(rules.apply,structuredClone(snapshot))
 assert.equal(local.save.coins,1551)
 disk.set('cake-preview15:cloud-v1/'+subject,{snapshot,queue,local,version:23,serial:25})
 const a=await connect(phone,()=>{})
 assert.equal(calls,1)
 assert.equal(a.current().save.coins,1551)
 assert.match(a.label(),/同步中/)
 await a.flush()
 assert.equal(reads,1)
 assert.equal(calls,2)
 assert.match(a.label(),/已同步/)
 assert.equal(record.version,28)
 const repeat=await handle({subject},{...queue.at(-1),base:27})
 assert.equal(repeat.version,28)
 const retry=await handle({subject},{base:23,batch:queue,expectedAccount:subject})
 assert.deepEqual(retry.ids,queue.map(i=>i.id))
 assert.equal(retry.version,28)
 const b=await connect({...phone,getStorageSync:()=>null,setStorageSync:()=>{}},()=>{})
 assert.equal(calls,3)
 assert.equal(b.current().save.completedOrders,2)
 assert.equal(b.current().save.totalScore,199)
 assert.equal(b.current().save.coins,1551)
 assert.equal(b.current().checkpoint,null)
 await assert.rejects(handle({subject},{expectedAccount:'other',id:'demo-26',base:28,action:{kind:'begin'}}),/账号已切换/)
 assert.equal(record.version,28)
 a.close();b.close()
 const before=structuredClone(record)
 const buy={id:'demo-26',action:{kind:'buy',key:'jam'}}
 const bad={id:'demo-27',action:{kind:'save',coins:99}}
 const send=(base,batch)=>handle({subject},{expectedAccount:subject,base,batch})
 await assert.rejects(send(28,[buy,bad]),/不接受直接写入余额或整份存档/)
 assert((await send(28,[buy,{id:'demo-27',action:{kind:'buy',key:'missing'}}])).rejected)
 assert.deepEqual(record,before)
 await assert.rejects(send(28,[buy,buy]),/操作标识无效/)
 await assert.rejects(send(28,Array(9).fill(buy)),/批次无效/)
 assert((await send(27,[buy])).conflict)
 assert.deepEqual(record,before)
 const first=await handle({subject},{base:28,...buy})
 const second={id:'demo-27',action:{kind:'buy',key:'jam'}}
 const resumed=await send(28,[buy,second])
 assert.equal(resumed.version,30)
 assert.equal(resumed.snapshot.save.coins,first.snapshot.save.coins-90)
 assert.equal(resumed.snapshot.save.inventory.jam,4)
 assert((await send(28,[second,buy])).conflict)
 console.log('PASS atomic rollback, duplicate IDs, batch size, stale version, partial acknowledgement and order checks')
 console.log('PASS colors=9, unknown rejected, entry=1 read, backlog=5 actions in 1 write, duplicate safe, account mismatch blocked, second device=1551 coins / 2 orders / 99.5')
}
run().catch(e=>{console.error(e);process.exitCode=1})
