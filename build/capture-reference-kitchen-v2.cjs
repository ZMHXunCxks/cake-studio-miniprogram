const fs=require('node:fs'),path=require('node:path'),automator=require('miniprogram-automator')
const out='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/evidence-visual-reproduction-v2-20261203'
const wait=ms=>new Promise(r=>setTimeout(r,ms))
async function until(f){const end=Date.now()+25000;while(Date.now()<end){if(await f())return;await wait(300)}throw Error('页面或模型加载超时')}
async function main(){
 fs.mkdirSync(out,{recursive:true})
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let baseline
 try{
  baseline=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:getApp().globalData.save}))
  fs.writeFileSync(path.join(out,'kitchen-storage-before-'+Date.now()+'.json'),JSON.stringify(baseline,null,2))
  // Isolate the reference state, then restore the exact latest checkpoint in finally.
  await m.evaluate(()=>{wx.removeStorageSync('cake_studio_checkpoint');getApp().globalData.save={...getApp().globalData.save,envOn:{}}})
  await m.reLaunch('/pages/kitchen/kitchen')
  await until(async()=>{const p=await m.currentPage();return p&&p.path==='pages/kitchen/kitchen'&&(await p.data()).ready})
  await wait(1800)
  const info=await m.evaluate(()=>{const p=getCurrentPages().pop();return {phase:p.data.phase,error:p.data.error,modelLoadMs:p.modelLoadMs,reference:!!p.scene.getObjectByName('reference-kitchen-v21'),camera:p.camera.position.toArray(),stats:p.webglRenderer.info.render,canvas:[p.width,p.height]}})
  await m.screenshot({path:path.join(out,'kitchen-reference-candidate.png')})
  fs.writeFileSync(path.join(out,'kitchen-reference-candidate.json'),JSON.stringify(info,null,2));console.log(info)
 }finally{
  if(baseline){
   const result=await require('./restore-verification-storage.cjs').restoreVerificationStorage(m,baseline)
   fs.writeFileSync(path.join(out,'kitchen-storage-restore.json'),JSON.stringify(result,null,2))
  }
  await m.disconnect()
 }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
