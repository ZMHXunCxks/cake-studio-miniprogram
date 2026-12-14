const assert=require('node:assert/strict'),fs=require('node:fs')
const ctx=new Proxy({measureText:s=>({width:s.length*13}),createLinearGradient:()=>({addColorStop(){}})},{get(o,k){return o[k]||(()=>{})}})
const callbacks={}
let pg
const platform={native:{createImage:()=>({})},wx:{loadStoreImages:()=>Promise.resolve()},top:()=>pg}
for(const evt of ['Start','Move','End','Cancel'])platform.native['onTouch'+evt]=fn=>callbacks[evt]=fn
const display={invalidate(){},metrics:{move(){}}}
const ui=require('../game/runtime/ui.js')(platform,display,ctx)
require('../game/runtime/input.js')(platform,ui,display)
const cat=require('../game/core/catalog.js'),cream=require('../game/pages/kitchen/core/cream-style.js').colors
const names=['选胚','备料','烤胚','装嘴','组装','抹面','挤花','装饰','写字']
let count=0,moves=0,taps=0,visits=[]
function test(name,id,extra,expected,action){
 const order=require('../game/core/orders.js').createOrder({coins:1000},()=>.31)
 const data={stages:names.map(v=>({name:v,state:'done'})),phase:'weigh',ready:true,order,creamColors:cream,wishInks:cat.WISH_INKS,wishBoards:cat.WISH_BOARDS,wishMode:'plaque',...extra}
 const seen=new Set()
 const visitor=e=>{const k=e.currentTarget.dataset;seen.add(k.type||k.key);taps++}
 pg={name,scroll:{},data,[action]:visitor}
 ui.draw(pg)
 function act(k,x,y){const p={clientX:x*ui.unit,clientY:y*ui.unit,identifier:2};callbacks[k]({touches:k==='End'?[]:[p],changedTouches:[p]})}
 for(let turn=0;turn<50;turn++){
   const hits=ui.hits.filter(b=>b.scroll?.id===id)
   assert(hits.length,id)
   const {clip,scroll}=hits[0]
   for(const b of hits.filter(v=>v.action===action)){
     const x=b.x+b.w*.5,y=b.y+b.h*.5
     if(ui.hitAt(x,y)!==b)continue
     act('Start',x,y);act('End',x,y)
   }
   if(scroll.offset>=scroll.max)break
   let x=clip.x+clip.w*.8,y=clip.y+clip.h*.8
   const t=taps
   act('Start',x,y)
   if(scroll.vertical)y-=Math.min(clip.h*.58,183)
   else x-=Math.min(clip.w*.58,160)
   act('Move',x,y);act('End',x,y)
   assert.equal(t,taps,id+' 误触')
   moves++
   ui.draw(pg)
   assert(pg.scroll[id]>scroll.offset,id+' 未能滚动')
 }
 const keys=expected.map(i=>i.key).sort()
 assert.deepEqual([...seen].sort(),keys,id)
 visits.push([ui.unit*390,id,action,keys.length]);count+=keys.length
}
let speedChecks=0,buttonChecks=0,multiChecks=0
// 首指标识可为 0，多指一起移动或松开时，不能只读 changedTouches 第一项。
function multiDrag(hit,x0,x1){
 const at=(id,x)=>({identifier:id,clientX:x*ui.unit,clientY:(hit.y+hit.h/2)*ui.unit})
 const a=at(0,x0),b=at(8,x0+4),c=at(0,x1)
 callbacks.Start({touches:[a],changedTouches:[a]})
 callbacks.Start({touches:[a,b],changedTouches:[b]})
 callbacks.Move({touches:[c,b],changedTouches:[b,c]})
 callbacks.End({touches:[],changedTouches:[b,c]})
 assert.equal(ui.pressed,null)
 multiChecks++
}
function consoleChecks(){
 const calls=[]
 const data={phase:'coatSpread',stages:names.map((name,i)=>({name,state:i===5?'current':i<5?'done':'locked'})),
   ready:true,order:require('../game/core/orders.js').createOrder({coins:0},()=>0),turnSpeed:100,
   coatName:'原味白',spreadProgress:71,tip:'现在拿抹刀抹平：顶面平贴、侧面直立，把纹路抹掉'}
 pg={name:'kitchen',scroll:{},data,onTurnSpeedChange:e=>calls.push(e.detail.value)}
 ui.draw(pg)
 const bounds=ui.layout(pg)
 const find=action=>ui.hits.find(h=>h.action===action)
 const send=(kind,h,x)=>{
   const p={identifier:7,clientX:x*ui.unit,clientY:(h.y+h.h/2)*ui.unit}
   callbacks[kind]({touches:kind==='End'?[]:[p],changedTouches:[p]})
 }
 const speed=find('onTurnSpeedChange')
 for(const n of [0,25,50,71,85,100]){
   send('Start',speed,speed.x+speed.w/2)
   send('Move',speed,speed.x+speed.w*n/100)
   send('End',speed,speed.x+speed.w*n/100)
   assert.equal(calls.at(-1),n)
   speedChecks++
 }
 multiDrag(speed,speed.x+speed.w*.85,speed.x+speed.w*.23)
 assert.equal(calls.at(-1),23)
 for(const key of ['onResetView','onOpenViews','onOpenDecor','askRestart','onOpenOrder','onToggleViewMode','onSpreadDone']){
   const h=find(key)
   assert(h&&h.y+h.h<=ui.B+1,key+' 底部安全区')
   assert(h.y>=ui.T-1&&(h.y+h.h<=bounds.top+.5||h.y>=bounds.end-.5),key+' 遮住场景')
   pg[key]=()=>calls.push(key)
   send('Start',h,h.x+h.w/2);send('End',h,h.x+h.w/2)
   assert.equal(calls.at(-1),key);buttonChecks++
 }
}
for(const dims of [[320,568,60,4],[375,667,65,4],[390,844,89,34],[430,932,101,34],[412,915,80,28],[768,1024,77,20]]){
 ui.size(...dims)
 consoleChecks()
 for(const tab of ['filling','deco','env']){
   const items=cat.CATALOG.filter(i=>i.cat===tab),tabs=Object.keys(cat.CAT_NAMES).map(key=>({key,name:cat.CAT_NAMES[key]}))
   for(const action of ['onTry','onBuy','onPreviewImage'])test('shop','shop-'+tab,{tab,items,tabs},items,action)
   test('preview','preview-'+tab,{selected:items[0],options:items,colors:cream,environment:tab==='env',movable:true},items,'onSelect')
   if(tab!=='env')test('preview','preview-colors',{selected:items[0],options:items,colors:cream,environment:false},cream,'onColor')
 }
 const env=cat.CATALOG.filter(i=>i.cat==='env').map(o=>({...o,on:true,movable:true}))
 test('kitchen','decor',{decorPanelOpen:true,environmentOptions:env},env,'onToggleDecor')
 test('kitchen','cream',{phase:'fill1Pipe',appliedCream:'white'},cream,'onSelectCreamColor')
 test('kitchen','ink',{phase:'write'},cat.WISH_INKS,'onWishColor')
 const chip=ui.hits.find(h=>h.scroll?.id==='ink'&&ui.hitAt(h.x+h.w/2,h.y+h.h/2)===h)
 const start=chip.x+chip.w/2,before=taps
 multiDrag(chip,start,start+30)
 assert(Math.abs(pg.scroll.ink-(chip.scroll.offset-30))<1e-6,'双指滑动未跟随第一指')
 assert.equal(taps,before,'双指滑动时误选字色')
 test('kitchen','board',{phase:'write'},cat.WISH_BOARDS,'onWishColor')
 const decos=cat.CATALOG.filter(i=>i.cat==='deco').concat(cat.BASE_FRUITS)
 test('kitchen','deco',{phase:'deco',decoOptions:decos},decos,'onSelectDeco')
}
console.log({cases:visits.length,count,moves,taps,speedChecks,buttonChecks,multiChecks})
fs.writeFileSync('build/scroll.json',JSON.stringify({cases:visits.length,count,moves,taps,speedChecks,buttonChecks,multiChecks,visits},null,2))
