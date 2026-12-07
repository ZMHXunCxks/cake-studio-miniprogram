const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const helper=path.join(__dirname,'restore-verification-storage.cjs')
assert.ok(fs.existsSync(helper),'缺少跳转失败后仍恢复存档的清理入口')
const {restoreVerificationStorage}=require(helper)
async function main(){
 let data={cake_studio_save_v1:'changed',cake_studio_checkpoint:'test'},app={globalData:{save:{coins:0}}},saved=false
 global.wx={getStorageInfoSync:()=>({keys:Object.keys(data)}),setStorageSync:(k,v)=>{data[k]=v},getStorageSync:k=>data[k],removeStorageSync:k=>{delete data[k]}}
 global.getApp=()=>app;global.getCurrentPages=()=>[{saveCheckpoint:()=>{saved=true}}]
 const result=await restoreVerificationStorage({reLaunch:async()=>{throw Error('navigation fixture timeout')},evaluate:async(fn,arg)=>fn(arg)},{storage:{cake_studio_save_v1:'original'},globalSave:{coins:300}})
 assert.deepEqual(data,{cake_studio_save_v1:'original'});assert.deepEqual(app.globalData.save,{coins:300});assert.equal(result.restored,true);assert.match(result.navigationWarning,/fixture timeout/)
 const legacy=await restoreVerificationStorage({reLaunch:async()=>{},evaluate:async(fn,arg)=>fn(arg)},{save:'legacy',checkpoint:'cp',globalSave:{coins:99}})
 assert.equal(data.cake_studio_save_v1,'legacy');assert.equal(data.cake_studio_checkpoint,'cp');assert.equal(legacy.restored,true)
 console.log('2 项清理检查通过：跳转失败/旧格式快照均恢复真实值')
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
