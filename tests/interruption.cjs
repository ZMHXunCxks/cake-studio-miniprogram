// 用真实注册的页面逻辑和内存存储，模拟正常保存、保存失败和写完主档后清断点失败。
const assert=require('node:assert/strict'),fs=require('node:fs')
const disk=new Map(),key='maoyu_game_v1:cake_studio_checkpoint'
let denyWrite=false,denyCleanup=false
global.wx={
  createCanvas:()=>({}),getStorageSync:k=>disk.get(k)||'',getSystemInfoSync:()=>({}),
  setStorageSync(k,v){
    if(denyWrite&&!k.endsWith('checkpoint'))throw Error('模拟主档写入失败')
    disk.set(k,v)
  },
  removeStorageSync(k){
    if(denyCleanup&&k===key)throw Error('模拟保存与清理之间中断')
    disk.delete(k)
  }
}
const platform=require('../game/runtime/platform.js')
const app={globalData:{save:null}}
platform.getApp=()=>app
platform.wx.showToast=()=>{}
let last
platform.Page=def=>{last=def}
require('../game/pages/home/home.js')
const home=last
require('../game/pages/kitchen/kitchen.js')
const kitchen=last
const storage=require('../game/core/storage.js')
const {createOrder}=require('../game/core/orders.js')
function page(def){
 return {...def,data:structuredClone(def.data),setData(obj){Object.assign(this.data,obj)},
   advancePhase(obj){this.setData(obj)},ensureWishVisible(){}}
}
function reopen(){
 app.globalData.save=storage.load()
 const h=page(home);h.onShow();h.onUnload()
 const p=page(kitchen);p.onLoad()
 return {resume:h.data.resume,phase:p.checkpoint?.phase||null}
}
function run(legacy,interrupt){
 disk.clear();denyWrite=denyCleanup=false
 const start=app.globalData.save={...storage.load(),coins:5000,inventory:{chocolate:2,oreo:2}}
 assert(storage.save(start))
 const order=createOrder(start,()=>0)
 const pg=page(kitchen)
 Object.assign(pg.data,{phase:'write',ready:true,order,wish:order.wish,rosetteCount:4})
 pg.appliedWish=order.wish
 pg.creamLayers={fill1:'white',fill2:'white',coat:'white'}
 pg.fruitLayers=[{oreo:2,chocolate:2},{oreo:2,chocolate:2}]
 pg.coatCoverage=95
 pg.data.recipe.forEach(i=>{i.poured=i.target;i.confirmed=true})
 pg.saveCheckpoint()
 if(legacy){
   const {phase,recipe,order,creamLayers,fruitLayers}=JSON.parse(disk.get(key))
   disk.set(key,JSON.stringify({phase,recipe,order,creamLayers,fruitLayers}))
 }
 assert.deepEqual(reopen(),{resume:true,phase:'write'})
 const before=JSON.stringify(app.globalData.save)
 denyWrite=true
 pg.onProduce()
 assert.equal(JSON.stringify(app.globalData.save),before)
 assert(!pg.settled)
 assert.deepEqual(reopen(),{resume:true,phase:'write'})
 denyWrite=false;denyCleanup=interrupt
 pg.onProduce()
 assert.equal(app.globalData.save.completedOrders,1)
 assert.equal(app.globalData.save.inventory.chocolate,1)
 assert.equal(app.globalData.save.inventory.oreo,1)
 const after=JSON.stringify(app.globalData.save)
 pg.onProduce()
 assert.equal(JSON.stringify(app.globalData.save),after)
 const restored=reopen()
 assert.equal(JSON.stringify(app.globalData.save),after)
 return {legacy,interrupt,restored,remaining:app.globalData.save.inventory.chocolate,orders:app.globalData.save.completedOrders}
}
const cases=[run(false,false),run(false,true),run(true,true)]
console.log(JSON.stringify(cases))
fs.mkdirSync('build',{recursive:true})
fs.writeFileSync('build/interruption.json',JSON.stringify(cases,null,2))
for(const row of cases)assert.deepEqual(row.restored,{resume:false,phase:null})
