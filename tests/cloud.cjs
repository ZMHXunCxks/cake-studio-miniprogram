require('./cloud-build.cjs')
const assert=require('node:assert/strict'),rules=require('../build/cloud-test/rules')
const client=require('../game/runtime/cloud-client')
const db=new Map(),disk=new Map()
const handle=require('../build/cloud-test/service')({...rules,transaction:(uid,fn)=>fn(structuredClone(db.get(uid)),v=>db.set(uid,structuredClone(v)))})
let offline=false,lost=false
const connect=(account,device)=>client({account,device,read:k=>disk.get(device+k),write:(k,v)=>disk.set(device+k,v),request:async e=>{
 if(offline)throw Error('offline')
 const r=await handle({subject:account},e)
 if(lost){lost=false;throw Error('response lost')}
 return r
}})
;(async()=>{
 const a=connect('alice','one'),b=connect('alice','two'),other=connect('bob','one')
 await a.sync();await b.sync()
 await assert.rejects(handle({}, {read:true}))
 await assert.rejects(handle({subject:'alice'},{base:0,id:'bad-1',action:{kind:'save',coins:999}}))
 await assert.rejects(handle({subject:'alice'},{base:0,id:'bad-2',action:{kind:'buy',key:'jam'}}))
 a.append({kind:'begin'});await a.sync()
 const {order}=a.status().snapshot
 const recipe=require('../build/cloud-test/core/recipe').RECIPE.map(i=>({...i,poured:i.target,confirmed:true}))
 const cp={kind:'checkpoint',phase:'write',recipe,creamLayers:{fill1:'white',fill2:'white',coat:'white'},coatCoverage:100,fruitLayers:[{},{}]}
 a.append(cp);await a.sync()
 await b.sync();assert.deepEqual(b.status().snapshot.checkpoint.order,order)
 const finish={kind:'finish',decorationCounts:{},rosettes:2,wish:order.wish,defoam:0,coins:900000}
 offline=true;a.append(finish);await assert.rejects(a.sync(),/offline/)
 const reopened=connect('alice','one')
 assert.equal(reopened.status().queue.length,1)
 offline=false;lost=true;await assert.rejects(reopened.sync(),/response lost/)
 assert.equal(db.get('alice').snapshot.save.coins,1240)
 await Promise.all([reopened.sync(),reopened.sync()])
 assert.equal(reopened.status().snapshot.save.completedOrders,1)
 b.append(finish);assert.equal(await b.sync(),'conflict')
 assert.equal(b.status().queue.length,1);b.useRemote()
 assert.equal(b.status().snapshot.save.coins,1240)
 assert([...disk.keys()].some(k=>k.includes('backup')))
 b.append({kind:'buy',key:'jam',price:0});await b.sync()
 assert.equal(b.status().snapshot.save.coins,1150)
 assert.equal(b.status().snapshot.save.inventory.jam,2)
 await other.sync();assert.equal(other.status().snapshot.save.coins,0)
 assert.equal(other.status().snapshot.checkpoint,null)
 const cross=await handle({subject:'bob'},{read:true,account:'alice'})
 assert.equal(cross.snapshot.save.coins,0)
 await reopened.sync();assert.deepEqual(reopened.status().snapshot,b.status().snapshot)
 console.log('PASS mock only: auth, isolation, checkpoint, offline restart, lost response, double settlement, device conflict + backup, purchase')
})().catch(e=>{console.error(e.stack.slice(0,300));process.exitCode=1})

