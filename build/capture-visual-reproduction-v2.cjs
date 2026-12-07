const fs=require('node:fs'),path=require('node:path')
const automator=require('miniprogram-automator')
const out='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/evidence-visual-reproduction-v2-20261203'
async function main(){
 fs.mkdirSync(out,{recursive:true})
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'})
 let baseline
 try{
  baseline=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:getApp().globalData.save,system:wx.getSystemInfoSync()}))
  const file=path.join(out,'storage-before-full-'+Date.now()+'.json');fs.writeFileSync(file,JSON.stringify(baseline,null,2))
  await m.reLaunch('/pages/shop/shop')
  const limit=Date.now()+15000
  while(Date.now()<limit){const p=await m.currentPage();if(p&&p.path==='pages/shop/shop'&&await p.$('.shop-nav'))break;await new Promise(r=>setTimeout(r,300))}
  const page=await m.currentPage();if(!page||page.path!=='pages/shop/shop')throw Error('商城未实际打开，不能记录视觉通过')
  await new Promise(r=>setTimeout(r,1000))
  await m.screenshot({path:path.join(out,'shop-current.png')})
  const layout=await m.evaluate(()=>new Promise(resolve=>{
   const q=wx.createSelectorQuery();q.selectViewport().boundingClientRect();
   for(const s of ['.shop-nav','.shop-panel','.shop-list','.card','.product-image','.card-info','.card-actions'])q.selectAll(s).boundingClientRect();q.exec(resolve)
  }))
  const after=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:getApp().globalData.save}))
  fs.writeFileSync(path.join(out,'shop-layout.json'),JSON.stringify({system:baseline.system,layout,storageUnchanged:JSON.stringify(after)===JSON.stringify({storage:baseline.storage,globalSave:baseline.globalSave})},null,2))
  const categories=[]
  for(let index=0;index<3;index++){
   const tabs=await page.$$('.tab');await tabs[index].tap();await new Promise(r=>setTimeout(r,500))
   const rects=await m.evaluate(()=>new Promise(resolve=>{const q=wx.createSelectorQuery();q.selectAll('.card').boundingClientRect();q.selectAll('.card-info').boundingClientRect();q.selectAll('.card-actions').boundingClientRect();q.exec(resolve)}))
   const fits=rects[0].every((card,i)=>rects[1][i].bottom<=card.bottom+.5&&rects[2][i].bottom<=card.bottom+.5)
   const tab=['filling','deco','env'][index];await m.screenshot({path:path.join(out,'shop-'+tab+'.png')})
   categories.push({tab,cards:rects[0].length,contentFits:fits});if(!fits)throw Error('商城文字或按钮超出卡片：'+tab)
  }
  fs.writeFileSync(path.join(out,'shop-categories.json'),JSON.stringify(categories,null,2))
  console.log(JSON.stringify({out,screen:baseline.system.windowWidth+'x'+baseline.system.windowHeight,layout:layout.slice(0,4)},null,2))
 }finally{if(baseline)await require('./restore-verification-storage.cjs').restoreVerificationStorage(m,baseline);await m.disconnect()}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
