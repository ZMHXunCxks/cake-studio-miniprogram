// 开发者工具集成验收。按钮/输入/称重走WXML事件；画圈走触摸处理；
// 涂抹覆盖通过真实paintCream绘制蒙版加速，不伪造覆盖率、摆放数量或结算。
const fs=require('node:fs');
const assert=require('node:assert/strict');
const automator=require('miniprogram-automator');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report={version:'0.2.3',checks:[],exceptions:[],method:'WXML tap/touch/input; circular touch handlers; accelerated real cream-mask painting; real raycast fruit/rosette placement. Not a physical-phone test.'};
let m,page,snapshot;
const check=(name,pass,detail)=>{report.checks.push({name,pass,detail});console.log(pass?'PASS':'FAIL',name,JSON.stringify(detail||''));assert.ok(pass,name);};
async function tap(selector='.op-main'){const el=await page.$(selector);assert.ok(el,selector);await el.tap();await wait(120);}
async function phase(want){const got=(await page.data()).phase;check('阶段 '+want,got===want,got);}
async function stir(){
 await wait(650);
 await m.evaluate(async()=>{
  const p=getCurrentPages().pop(); const expected=p.data.phase;
  const center=p.getScreenCenter(p.currentBowl().group); const radius=60;
  p.onTouchStart({touches:[{x:center.x+radius,y:center.y}]});
  for(let i=1;i<=115&&p.data.phase===expected;i++){
   await new Promise(r=>setTimeout(r,20));
   p.onTouchMove({touches:[{x:center.x+Math.cos(i*.12)*radius,y:center.y+Math.sin(i*.12)*radius}]});
  }
  p.onTouchEnd();
 });
}
async function paint(){
 await m.evaluate(async()=>{
  const p=getCurrentPages().pop();const mode=p.data.phase.endsWith('Pipe')?'pipe':'spread';
  let last;
  for(const target of p.currentTargets()){
   if(target.kind==='side'){
    for(let s=0;s<24;s++)for(let b=0;b<3;b++){
     const u=(s+.5)/24,v=(b+.5)/3;
     const point=p.camera.position.clone().set(Math.sin(u*Math.PI*2)*.157,(v-.5)*.142,Math.cos(u*Math.PI*2)*.157);
     target.ridge.localToWorld(point);
     last={hit:{uv:{x:u,y:v},point},target};p.paintCream(last.hit,target,mode);
    }
   }else{
    for(const r of [.12,.4])for(let s=0;s<32;s++){
     const u=.5+Math.cos(s*Math.PI/16)*r,v=.5+Math.sin(s*Math.PI/16)*r;
     const point=p.camera.position.clone().set((u-.5)*.304,(v-.5)*.304,0);
     target.ridge.localToWorld(point);
     last={hit:{uv:{x:u,y:v},point},target};p.paintCream(last.hit,target,mode);
    }
   }
  }
  await new Promise(r=>setTimeout(r,130));p.paintCream(last.hit,last.target,mode);
 });
 check('真实蒙版覆盖率达标',(await page.data()).spreadProgress>=85,(await page.data()).spreadProgress);
}
async function place(finishing){
 await wait(700);
 return m.evaluate((isFinishing)=>{
  const p=getCurrentPages().pop();p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld();
  const target=isFinishing?p.outer.top.smooth:p.currentTargets()[0].smooth;
  for(let i=0;i<8;i++){
   const angle=i*Math.PI/4;
   const point=p.camera.position.clone().set(Math.cos(angle)*.09,Math.sin(angle)*.09,.001);
   target.localToWorld(point);point.project(p.camera);
   const t={x:(point.x*.5+.5)*p.width,y:(-.5*point.y+.5)*p.height};
   if(isFinishing)p.onTouchStart({touches:[t]});else p.assemblyTouch(t);
  }
  p.onTouchEnd();return isFinishing?p.data.rosetteCount:p.fruitCount;
 },finishing);
}
(async()=>{
 m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});
 m.on('exception',e=>report.exceptions.push(e));
 try{
  snapshot=await m.evaluate(()=>{
   const p=getCurrentPages().pop();if(p.saveCheckpoint&&p.data.ready)p.saveCheckpoint();
   return {save:wx.getStorageSync('cake_studio_save_v1'),checkpoint:wx.getStorageSync('cake_studio_checkpoint'),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))};
  });
  fs.writeFileSync(__dirname+'/save-before-v0.2.3.json',JSON.stringify(snapshot,null,2));
  page=await m.reLaunch('/pages/kitchen/kitchen');await page.waitFor(1800);
  await m.evaluate(()=>getCurrentPages().pop().onRestart());
  const initial=await m.evaluate(()=>{const p=getCurrentPages().pop();return {ready:p.data.ready,error:p.data.error,wall:p._wallTextureStatus};});
  check('3D和新背景就绪',initial.ready&&!initial.error&&initial.wall==='ready',initial);
  await tap('.hud-btn');await wait(350);
  await m.screenshot({path:__dirname+'/v0.2.3-kitchen.png'});
  for(const duration of [3450,2100,1800]){
   const el=await page.$('.op-main');await el.touchstart();await wait(duration);await el.touchend();await tap('.mini-btn.primary');
  }
  for(let i=0;i<4;i++)await tap();await tap('.mini-btn.primary');await phase('separate');
  for(let i=0;i<4;i++)await tap();await phase('yolkMix');
  await stir();await phase('whip');await stir();await phase('foldReady');
  await tap();await stir();await phase('bake');
  check('温柔翻拌未严重消泡',(await page.data()).defoam<5,(await page.data()).defoam);
  await tap();await wait(5300);await phase('nozzlePlace');
  await tap();await wait(700);await tap();await wait(700);await phase('slice');
  await tap();await wait(1000);await tap();await wait(1000);await phase('fill1Pipe');
  const order=(await page.data()).order;
  await tap('.color-item[data-key="'+order.cream+'"]');
  for(let layer=1;layer<=2;layer++){
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Spread');
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Fruit');
   await tap('.op-btn[data-type="'+order.fruit+'"]');
   check('射线摆放夹心水果 '+layer,await place(false)>=4);
   await tap('.mini-btn.primary');await wait(650);
  }
  await phase('coatPipe');await paint();await tap('.mini-btn.primary');await phase('coatSpread');
  await paint();await tap('.mini-btn.primary');await phase('pipe');
  check('射线挤出至少4朵真实奶油花',await place(true)>=4,(await page.data()).rosetteCount);
  await tap();await phase('deco');await tap();await phase('write');
  const input=await page.$('.wish-input');await input.input(order.wish);
  await tap('.weigh-actions .mini-btn');await wait(350);
  await m.screenshot({path:__dirname+'/v0.2.3-finished-cake.png'});
  await tap('.mini-btn.primary');await phase('result');
  const result=await page.data();report.result={score:result.score,coins:result.coinsEarned,stars:result.stars};
  check('出品后所有步骤完成',result.stages.every(s=>s.state==='done'));
  check('结算成功',result.coinsEarned>0,report.result);
  await m.screenshot({path:__dirname+'/v0.2.3-result.png'});
  const coins=result.totalCoins;await m.evaluate(()=>getCurrentPages().pop().onProduce());
  check('重复出品不重复奖励',(await page.data()).totalCoins===coins);
  await tap();await phase('weigh');
  check('新订单不残留花朵或祝福',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.decoGroup.children.length===0&&!p.wishPlane.visible&&!p.settled;}));
  check('无捕获到的运行时异常',report.exceptions.length===0,report.exceptions);
  report.pass=true;
 }finally{
  if(snapshot){
   await m.reLaunch('/pages/home/home');
   await m.evaluate(s=>{
    getApp().globalData.save=s.globalSave;
    for(const pair of [['cake_studio_save_v1',s.save],['cake_studio_checkpoint',s.checkpoint]]){
     if(pair[1])wx.setStorageSync(pair[0],pair[1]);else wx.removeStorageSync(pair[0]);
    }
   },snapshot);
   page=await m.reLaunch('/pages/kitchen/kitchen');await wait(1000);
   report.saveRestored=true;
  }
 }
})().catch(e=>{report.pass=false;report.error=e.stack;console.error(e);process.exitCode=1;}).finally(async()=>{
 fs.writeFileSync(__dirname+'/verification-v0.2.3.json',JSON.stringify(report,null,2));
 if(m)await m.disconnect();
});
