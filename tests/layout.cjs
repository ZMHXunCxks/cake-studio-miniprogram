// 有限画布只核对点击区域与绑定；真实绘制另在微信开发者工具验证。
const assert=require('node:assert/strict'),fs=require('node:fs')
global.wx={createCanvas:()=>({})}
const api=require('../game/runtime/platform.js'),catalog=require('../game/core/catalog.js')
const stub=()=>{}
const ctx=new Proxy({measureText:t=>({width:t.length*13}),createLinearGradient:()=>({addColorStop:stub})},{get:(obj,k)=>obj[k]||stub})
const ui=require('../game/runtime/ui.js')({native:{createImage:()=>({})},wx:{loadStoreImages:()=>Promise.resolve()}}, {},ctx)
const definitions={}
for(const path of ['home/home','shop/shop','kitchen/preview','kitchen/kitchen']){
 api.Page=pg=>{definitions[path.split('/')[1]]=pg}
 require('../game/pages/'+path+'.js')
}
const phases=eval(fs.readFileSync('game/pages/kitchen/kitchen.js','utf8').match(/const VALID_PHASES = (\[[^\]]+\])/)[1])
const resolutions=[[320,568,60,4],[375,667,65,4],[390,844,89,34],[430,932,101,34],[412,915,80,28],[768,1024,77,20]]
const actions=new Set(),invalid=[]
let cases=0,controls=0
const order=require('../game/core/orders.js').createOrder({coins:3000},()=>.21)
const list=catalog.CATALOG
const goods=list.filter(x=>x.cat==='filling')
const defaults={order,coatName:'原味白',ready:true,scoreDetails:[],score:99,creamColors:catalog.CREAM_COLORS,fillingOptions:goods,decoOptions:list.filter(x=>x.cat==='deco'),environmentOptions:list.filter(x=>x.cat==='env').map(v=>({...v,movable:true,on:true}))}
for(const [w,h,t,b] of resolutions){
 ui.size(w,h,t,b)
 function check(name,overrides={}){
   const pg=definitions[name]
   const page={...pg,name,scroll:{},data:{...pg.data,...defaults,...overrides}}
   ui.draw(page)
   cases++
   for(const hit of ui.hits){
     if(!hit.action||typeof hit.action!=='string')continue
     const {x,y,w:width,h:height,action,clip}=hit
     if(!['back','keyboard','canvas'].includes(action))assert.equal(typeof pg[action],'function',name+' '+action)
     if(clip&&(x<clip.x||x+width>clip.x+clip.w+.5||y<clip.y||y+height>clip.y+clip.h+.5))continue
     // 评分遮罩的中间是详情卡，只有四周可点按关闭。
     const tapX=action==='onCloseSheet'&&width===390?8:x+width/2
     if(y<0||x<0||y+height>ui.H+1||x+width>391||ui.hitAt(tapX,y+height/2)!==hit){
       invalid.push({w,h,name,action,phase:page.data.phase,x,y,width,height,bottom:ui.H})
     }
     controls++
     actions.add(action)
   }
 }
 check('home',{starterRewardNotice:true})
 check('shop',{items:goods})
 for(const cat of ['filling','deco','env']){
   const options=list.filter(i=>i.cat===cat)
   check('preview',{selected:options[0],options,environment:cat==='env',movable:true})
 }
 const work={title:'草莓见面礼',layers:['芝士','原味奶油'],colours:[0xffffff,0xffffff,0xffffff],score:100}
 for(const panel of ['letters','stats','settings','invite','album','menu','']){
   check('home',{panel,agenda:require('../game/core/letters').agenda(),history:[],menu:[order,order],connected:true,theme:'berry',answer:'berry',settings:{},album:Array(6).fill(work),index:0,cut:true})
 }
 check('kitchen',{phase:'result',work,resultModalOpen:true,cut:true})
 for(const phase of phases)check('kitchen',{phase,appliedCream:'white',fruitCount:4,decoCount:3})
 for(const extra of [{viewPanelOpen:true},{decorPanelOpen:true},{currentUnit:'枚'},{pendingMaterial:{name:'可可'}},{orderDetailsOpen:true},{phase:'result',resultModalOpen:true},{phase:'result',admireMode:true},{phase:'result',scoreDetailsOpen:true},{phase:'write',wishMode:'cake'},{currentConfirmed:true}])check('kitchen',extra)
}
const result={resolutions,cases,controls,actions:Array.from(actions).sort(),invalid}
fs.writeFileSync('build/layout.json',JSON.stringify(result,null,2))
console.log('layout',cases,controls,actions.size,'invalid',invalid.length,invalid.slice(0,3))
assert.equal(invalid.length,0)
