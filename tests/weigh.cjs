// 直接运行游戏中注册的称料方法；时间点可控，不依赖微信或个人存档。
const assert=require('node:assert/strict'),fs=require('node:fs')
global.wx={createCanvas:()=>({})}
const api=require('../game/runtime/platform.js')
let def
api.Page=page=>{def=page}
require('../game/pages/kitchen/kitchen.js')
assert(def)
const report=[]
for(const recipe of def.data.recipe.filter(row=>row.unit==='g')){
 for(const hz of [30,60,90,120]){
   const item={...recipe,poured:0}
   const page={...def,data:{...def.data,currentKey:item.key,recipe:[item]},ingredients:{items:{}},pourPoints:{material:{color:{set(){}}}},
     updatePourVisual(){},display:{meterChanged(){}},setData(patch){Object.assign(this.data,patch)}}
   page.onPourStart()
   const c=page._pourClock
   const start=c.last
   if(item.key==='flour'){
     page.advancePour(start+300)
     assert.equal(item.poured,0)
     page.flourMotion.t=1
     page.advancePour(start+520)
     assert.equal(item.poured,0)
   }
   const from=c.last
   let worst=0
   for(let i=1;i<=hz;i++){
     const t=from+Math.round(i*1000/hz)
     page.advancePour(t)
     page.advancePour(t)
     assert.equal(page._scale.value,item.poured)
     assert(Math.abs(item.poured-(t-from)/1000*item.rate)<1e-8)
     worst=Math.max(worst,Math.abs(Math.round(page._scale.value)-item.poured))
   }
   page.onPourEnd()
   assert.equal(page._pourClock,null)
   assert(!page.data.pouring)
   const result=item.poured
   page.advancePour(from+2000)
   assert.equal(item.poured,result)
   assert.equal(Math.round(result),page.data.scaleWeight)
   assert(worst<=.5)
   report.push({key:item.key,hz,amount:result,worst})
 }
}
fs.writeFileSync('build/scale-unit.json',JSON.stringify(report,null,2))
console.log('per-second checks',report.length,'max displayed difference',Math.max(...report.map(i=>i.worst)))
