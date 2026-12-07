async function restoreVerificationStorage(m,before){
 const snapshot=before.storage?{storage:before.storage,globalSave:before.globalSave}:{storage:Object.fromEntries([['cake_studio_save_v1',before.save],['cake_studio_checkpoint',before.checkpoint]].filter(([,v])=>v!=='')),globalSave:before.globalSave}
 let navigationWarning=''
 try{
  // Test cleanup only: stop the current fixture's onHide from saving again if navigation fails.
  await m.evaluate(()=>{const p=getCurrentPages().pop();if(p&&p.saveCheckpoint)p.saveCheckpoint=()=>{}})
  await m.reLaunch('/pages/home/home')
 }catch(error){navigationWarning=error.message}
 finally{
  await m.evaluate(s=>{
   for(const k of wx.getStorageInfoSync().keys)if(k.startsWith('cake_studio')&&!Object.prototype.hasOwnProperty.call(s.storage,k))wx.removeStorageSync(k)
   for(const [k,v]of Object.entries(s.storage))wx.setStorageSync(k,v)
   getApp().globalData.save=s.globalSave
  },snapshot)
 }
 const after=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:getApp().globalData.save}))
 const expected=Object.entries(snapshot.storage).every(([k,v])=>JSON.stringify(after.storage[k])===JSON.stringify(v))
 const noExtra=Object.keys(after.storage).filter(k=>k.startsWith('cake_studio')).every(k=>Object.prototype.hasOwnProperty.call(snapshot.storage,k))
 if(!expected||!noExtra||JSON.stringify(after.globalSave)!==JSON.stringify(snapshot.globalSave))throw Error('存档清理恢复核对不一致，保留当次快照后停止')
 return {restored:true,navigationWarning}
}
module.exports={restoreVerificationStorage}
