require('../game/runtime/cloud-config.js').enabled=true // Mock cloud in this test process only
const assert=require('node:assert/strict')
const entry=require('../game/runtime/local-entry')
const noop=()=>{}
const reply={result:{account:'demo',version:34,snapshot:{save:{coins:1551,completedOrders:2}}}}
async function trial(mode,expected){
 let calls=0,notice='',active,writes=0,late
 const native={
  cloud:{init(){if(mode==='INIT')throw Error('init')},async callFunction({data}){
    calls++
    assert.deepEqual(data,{read:true})
    if(mode==='READ')throw {errCode:-55,errMsg:'network'}
    if(mode==='AUTH')throw Error('permission denied')
    if(mode==='EMPTY')return {}
    if(mode==='DATA')return {result:{account:'demo',version:34}}
    if(mode==='TIME')return new Promise(()=>{})
    if(mode==='late'&&calls===1)return new Promise(resolve=>{late=resolve})
    return reply
  }},
  getStorageSync(k){
   if(k.endsWith(':device'))return 'demoDevice'
   if(mode==='CACHE')throw Error('disk')
   if(mode==='FORMAT')return '{bad'
   if(mode==='OLDER')return {queue:[],serial:31,version:35}
   return null
  },
  setStorageSync(k){if(k.includes('policy'))return;writes++;if(mode==='DISK')throw Error('disk full')}
 }
 const e=entry(native,noop,c=>{if(mode==='HOME')throw Error('render');active=c})
 const ui={c:new Proxy({},{get:()=>noop}),checks:noop,wrap:noop,box:noop,pic:noop,cherries:noop,T:90,B:780,H:850,unit:1,colors:{},
   text(t){notice=t},button(x,y,w,h,title,fn){if(title==='同意并继续')ui.start=fn;if(title==='开始做蛋糕')ui.play=fn}}
 e.draw(ui);await ui.start();e.draw(ui);if(ui.play){ui.play();if(e.open)e.draw(ui)}
 if(expected){
   assert(e.open)
   assert(notice.includes(expected),mode+' '+notice)
   assert(!notice.includes('demoDevice'))
   if(mode!=='DISK'&&mode!=='HOME')assert.equal(writes,0)
 }else{
   assert(!e.open)
   assert.equal(active.current().save.coins,1551)
   late?.({result:{...reply.result,version:1}})
   await Promise.resolve()
   assert.equal(writes,1)
   active.close()
 }
 assert.equal(calls,mode==='INIT'?0:['TIME','late','EMPTY','READ'].includes(mode)?2:1)
}
async function run(){
 const original=global.setTimeout
 global.setTimeout=(fn,t)=>original(fn,t===300?1:20)
 try{
   for(const code of ['INIT','AUTH','EMPTY','DATA','TIME','READ','FORMAT','CACHE','DISK','OLDER','HOME'])await trial(code,code)
   await trial('late');await trial('success')
 }finally{global.setTimeout=original}
 console.log('PASS 11 failure states, late response isolation, single read on success')
}
run().catch(error=>{console.error(error);process.exitCode=1})
