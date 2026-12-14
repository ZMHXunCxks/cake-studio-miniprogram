// 完全独立的两台模拟设备。连接与分享均使用本地替身。
const assert=require('node:assert/strict')
require('./cloud-build.cjs')
const root='../build/cloud-test/'
const rules=require(root+'rules'),{RECIPE}=require(root+'core/recipe')
const orders=require(root+'core/orders')
const connect=require('../game/runtime/cloud-sync')
const book=require('../game/runtime/souvenir')
const cream=require('../game/pages/kitchen/core/cream-meter')
for(let coins=0;coins<=1300;coins+=5){
  const save={coins,completedOrders:coins%12}
  const menu=orders.menu(save)
  assert.equal(new Set(menu.map(o=>o.title)).size,2)
  for(const order of menu)assert(orders.budget(order,save).free>=0)
  assert(orders.budget(orders.createOrder(save,()=>.5),save).free>=0)
}
const top=cream.create({},'fill1Pipe')
for(let j=0;j<16;j++){
  const a=j*Math.PI/4,r=j<8?.22:.42
  top.prev=null
  const v=cream.stroke(top,false,{x:.5+r*Math.cos(a),y:.5+r*Math.sin(a)},()=>{})
  assert(v<.65)
}
const {agenda,prepare,recipes}=require('../game/core/letters')
for(let w=0;w<8;w++){
 const a=agenda([],new Date(2026,11,14+w*7))
 assert.equal(a.week,w%4)
 for(const key of a.theme[2]){
  const sample=prepare(key,-1)
  assert(sample.order.title&&sample.fruitLayers.length===2)
 }
}
for(const key of Object.keys(recipes)){
 const {order,fruitLayers}=prepare(key,-1)
 assert(order.fillings.every(it=>fruitLayers.every(layer=>layer[it.key]===1)))
}
const sparse=top.d
let full
for(let y=0;y<=16;y++)for(let x=0;x<=16;x++)full=cream.stroke(top,false,{x:x/16,y:y/16},()=>{})
assert(full>.999)
const seam=cream.create({},'coatPipe')
for(const x of [.99,.01])cream.stroke(seam,true,{x,y:.5},()=>{})
assert(seam.s>120&&seam.s<220)
let record,offline=false
const handle=require(root+'service')({...rules,transaction:(id,fn)=>fn(structuredClone(record),r=>record=structuredClone(r))})
function phone(){
  const disk=new Map()
  return {getStorageSync:k=>disk.get(k),setStorageSync:(k,v)=>disk.set(k,v),cloud:{init(){},async callFunction({data}){
    if(offline)throw Error('offline')
    return {result:await handle({subject:'lemon-test'},data)}
  }}}
}
async function run(){
  const a=await connect(phone(),()=>{})
  assert(a.choices)
  await new Promise(resolve=>a.begin({},resolve,1))
  const order=a.current().order
  assert.equal(order.title,orders.menu(a.current().save)[1].title)
  const art={items:[{type:'rosette',r:.02,p:[.1,.001,.01],q:[0,0,0,1],s:[1,1,1]}],mode:'cake',ink:'auto',board:'ivory',wish:false}
  const cp={phase:'pipe',order,recipe:RECIPE.map(r=>({...r,confirmed:true,poured:r.target})),creamLayers:{fill1:'white',fill2:'white',coat:'pink'},fruitLayers:[{},{}],art}
  offline=true;a.savePoint(cp,a.current().save);await a.flush()
  assert.match(a.label(),/暂存/);assert(!record.snapshot.checkpoint)
  offline=false;await a.flush()
  const b=await connect(phone(),()=>{})
  assert.deepEqual(b.current().checkpoint.art,art)
  assert.throws(()=>rules.apply(b.current(),{...cp,kind:'checkpoint',art:{items:[{...art.items[0],p:[9,0,0]}]}}))
  a.close();b.close()
  const wx=phone();wx.scope='one'
  for(let id=1;id<=8;id++)book.collect(wx,{id,layers:['草莓','蓝莓'],wish:'不应发出'})
  assert.equal(book.read(wx,'album',[]).length,6)
  let request
  book.share({shareAppMessage:e=>request=e},book.read(wx,'album',[])[0],assert.fail)
  assert.equal(request.query,'lemon=berry');assert(!JSON.stringify(request).includes('不应发出'))
  book.mark(wx,'open');book.mark(wx,'open')
  assert.equal(Object.values(book.read(wx,'counts',{})).flat().filter(k=>k==='open').length,1)
  wx.scope='two';assert.equal(book.read(wx,'album',[]).length,0)
  console.log('PASS 261 budgets, coverage',sparse,top.d,'seam',seam.s,'offline replay, second device, six works, private share')
}
run().catch(e=>{console.error(e);process.exitCode=1})
