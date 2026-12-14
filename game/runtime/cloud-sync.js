const session=require('./cloud-client.js')
const initialized=new WeakSet()
function failure(code,cause){
 const error=Error(code)
 error.entryCode=code
 const id=String(cause?.errCode??cause?.code??'')
 if(/^-?\d{1,8}$/.test(id))error.wxCode=id
 return error
}
// 首次只读请求可以重试。写入和冲突处理始终沿用原队列和操作编号。
async function readFirst(call,onRetry){
 for(let attempt=0;attempt<2;attempt++){
   let timer
   try{
     const result=await Promise.race([call({read:true}),new Promise((_,reject)=>{
       timer=setTimeout(()=>reject(failure('TIME')),attempt?8000:5000)
     })])
     if(!result)throw failure('EMPTY')
     return result
   }catch(e){
     const msg=String(e?.errMsg||e?.message||'')
     if(/permission|unauthori[sz]ed|Invalid identity|权限|未授权/i.test(msg))throw failure('AUTH',e)
     if(attempt){
       if(e?.entryCode)throw e
       throw failure(/timeout|超时/i.test(msg)?'TIME':'READ',e)
     }
   }finally{clearTimeout(timer)}
   onRetry?.()
   await new Promise(resolve=>setTimeout(resolve,300))
 }
}
const clone=x=>JSON.parse(JSON.stringify(x))
const simplify=text=>String(text||'').toLowerCase().replace(/[\s!！,，.。?？~～、·❤♥♡✦☆★]/g,'')
function point(cp,includeArt){
 const {phase,recipe,creamLayers,fruitLayers,eggsLeft,sliceCount,turnSpeed,coatCoverage}=cp
 return {kind:'checkpoint',...(includeArt&&cp.art?{art:cp.art}:{}),phase,recipe:recipe.map(({key,poured,confirmed})=>({key,poured,confirmed})),
   creamLayers,fruitLayers:(fruitLayers||[]).map(layer=>Object.fromEntries(
     Object.entries(layer||{}).filter(([,count])=>count!==0))),
   eggsLeft,sliceCount,turnSpeed,coatCoverage,currentKey:cp.currentKey,
   stirRatio:cp.stirRatio,defoam:cp.defoam}
}
module.exports=async function connect(native,refresh,onRetry){
 if(!initialized.has(native.cloud)){
   try{
     await native.cloud.init({env:require('./cloud-config.js').env,traceUser:false})
     initialized.add(native.cloud)
   }catch(e){throw failure('INIT',e)}
 }
 const call=async data=>{
   return (await native.cloud.callFunction({name:require('./cloud-config.js').name,data})).result
 }
 const first=await readFirst(call,onRetry)
 const account=first.account
 if(typeof account!=='string'||!account)throw failure('AUTH')
 if(!first.snapshot?.save||!Number.isSafeInteger(first.version)||first.version<0)throw failure('DATA')
 const prefix='cake-preview15:'
 const read=k=>{
   let value
   try{value=native.getStorageSync(prefix+k)}catch(e){throw failure('CACHE',e)}
   if(value==null||value==='')return null
   if(k==='device')return value
   if(typeof value==='string'){
     try{value=JSON.parse(value)}catch(e){throw failure('FORMAT')}
   }
   if(!Array.isArray(value?.queue)||!Number.isSafeInteger(value.version)||!Number.isSafeInteger(value.serial)){
     throw failure('FORMAT')
   }
   return value
 }
 const write=(k,v)=>{
   try{native.setStorageSync(prefix+k,v)}catch(e){throw failure('DISK',e)}
 }
 let device=read('device')
 if(!device){
   device=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2)
   write('device',device)
 }
 let initial=first
 const local=session({account,read,write,device,batchLimit:first.checksAccount&&first.batchLimit===8?8:1,request:async e=>{
   const cached=initial
   initial=null
   if(e.read&&cached)return cached
   if(!e.read){
     if(first.checksAccount)return call({...e,expectedAccount:account})
     if((await call({read:true})).account!==account)throw Error('账号已切换')
   }
   return call(e)
 }})
 // 已确认是同一微信，先展示该账号在手机上保存的最新进度，后台按原编号补发。
 const saved=local.status()
 if(saved&&saved.version>first.version)throw failure('OLDER')
 const resume=saved?.queue.length&&saved.local&&!saved.conflict
 let status=resume?'pending':await local.sync()
 if(status==='conflict'){
   const use=await new Promise(resolve=>native.showModal({title:'另一台设备已更新进度',
     content:'读取云端进度前会备份本机未同步的操作。取消可保留当前记录并退出云存档。',
     confirmText:'读取云端',success:r=>resolve(r.confirm),fail:()=>resolve(false)}))
   if(!use)throw Error('保留本机记录')
   local.useRemote()
   status=await local.sync()
   if(status!=='synced')throw Error('读取云存档失败')
 }
 let timer,delay=900,busy=false,closed=false,paused=false,inFlight
 const current=()=>{const s=local.status();return s.local||s.snapshot}
 function update(value){status=value;refresh()}
 function schedule(ms){clearTimeout(timer);timer=setTimeout(flush,ms)}
 function flush(){
   if(!inFlight)inFlight=syncQueue().finally(()=>{inFlight=null})
   return inFlight
 }
 async function syncQueue(){
   clearTimeout(timer)
   if(closed||paused||status==='conflict'||!local.status().queue.length)return
   try{
     const result=await local.sync()
     if(closed)return
     if(result==='conflict'){
       update(result)
       native.showModal({title:'进度冲突，已暂停同步',content:'本机操作已保留。请重新打开小游戏，选择是否读取云端进度。',showCancel:false})
       return
     }
     delay=900
     if(local.status().queue.length){schedule(50);return}
     update('synced')
   }catch(e){
     if(closed||paused)return
     const msg=String(e.errMsg||e.message||'')
     if(/无效的游戏操作|账号已切换/.test(msg)){
       paused=true
       clearTimeout(timer)
       update('rejected')
       native.showModal({title:'已保留本机进度',content:msg.includes('账号已切换')?'微信账号已切换，请用原账号重新进入。':'云端未接受这次操作。请保留本机缓存，重新进入后再试。',showCancel:false})
       return
     }
     update('offline');schedule(delay);delay=Math.min(30000,delay*2)
   }
 }
 async function refreshHome(apply){
   if(busy||paused||closed||status==='conflict')return
   if(local.status().queue.length)return flush()
   busy=true
   update('pending')
   try{
     await local.sync()
     if(!closed){apply(current().save);update('synced')}
   }catch(e){
     if(e.message==='账号已切换'){
       paused=true
       update('rejected')
       native.showModal({title:'微信账号已切换',content:'请重新进入游戏，读取当前账号的进度。',showCancel:false})
     }else update('offline')
   }finally{busy=false}
 }
 function record(action,snapshot){
   if(closed||paused||status==='conflict')throw Error('同步暂停')
   local.append(action,snapshot)
   update('pending')
   schedule(250)
 }
 function begin(page,go,choice){
   if(busy||closed||paused||status==='conflict')return native.showToast({title:busy?'进度同步中，请稍候':'同步暂停，请重新进入',icon:'none'})
   if(current().order)return go()
   busy=true
   try{
     if(!local.status().queue.some(item=>item.action.kind==='begin'))record({kind:'begin',choice:first.menuVersion===1?choice:undefined},current())
   }catch(e){busy=false;native.showToast({title:'无法保存订单',icon:'none'});return}
   flush().then(()=>{
     busy=false
     if(page._disposed||closed)return
     if(status==='synced'&&current().order)go()
     else native.showToast({title:'请联网后重试接单',icon:'none'})
   })
 }
 if(resume)schedule(0)
 return {
   scope:account,choices:first.menuVersion===1,begin,flush,current,refreshHome,get busy(){return busy||paused||status==='conflict'},
   close(){closed=true;clearTimeout(timer)},
   label(){return ({synced:'已同步',pending:'同步中…',offline:'本机暂存 · 重试',conflict:'进度冲突',rejected:'同步暂停'})[status]},
   store(save,action){
     try{
       const next={...current(),save}
       if(action.kind==='finish'){
         const {checkpoint,wish,...finish}=action
         const words=simplify(wish)
         finish.wish=!words?'':words.includes(simplify(next.order.wish))?next.order.wish:'其他'
         record([point(checkpoint,first.menuVersion===1),finish],{save,order:null,checkpoint:null})
       }else record(action,next)
       return true
     }catch(e){return false}
   },
   savePoint(cp,save){
     if(!current().order)return
     const checkpoint={...cp,completedAtStart:save.completedOrders}
     if(JSON.stringify(current().checkpoint)===JSON.stringify(checkpoint))return
     record(point(cp,first.menuVersion===1),{...current(),checkpoint:clone(checkpoint)})
   },
   restart(){
     if(current().checkpoint)record({kind:'restart'},{...current(),checkpoint:null})
   }
 }
}
