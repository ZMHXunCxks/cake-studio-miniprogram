// 开发者工具集成验收。按钮/输入/称重走WXML事件；画圈走触摸处理；
// 涂抹覆盖通过真实paintCream绘制蒙版加速，不伪造覆盖率、摆放数量或结算。
const fs=require('node:fs');
const assert=require('node:assert/strict');
const automator=require('miniprogram-automator');
const Jimp=require('jimp');
const {CATALOG}=require('../miniprogram/core/catalog.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report={version:'0.2.7',checks:[],exceptions:[],method:'WeChat DevTools; WXML tap/input/drag, scripted circular touch and real mask drawing/raycast placement; screenshot and WebGL frame validation.'};
let m,page,snapshot;
const check=(name,pass,detail)=>{report.checks.push({name,pass,detail});console.log(pass?'PASS':'FAIL',name,JSON.stringify(detail||''));assert.ok(pass,name);};
async function until(condition, name, timeout=12000) {
 const deadline=Date.now()+timeout;
 do {
  if(await condition())return;
  await wait(180);
 }while(Date.now()<deadline);
 throw new Error('等待超时：'+name);
}
async function tap(selector='.op-main'){
 await until(async()=>!!(await page.$(selector)),selector);
 const el=await page.$(selector);assert.ok(el,selector);await el.tap();await wait(350);
}
async function usePage(path){
 const limit=Date.now()+9000;
 do {
  page=await m.currentPage();
  if(page&&page.path===path)return;
  await wait(180);
 }while(Date.now()<limit);
 throw new Error('Route did not open: '+path);
}
async function shot(name) {
 const path=__dirname+'/v0.2.7-'+name+'.png';
 for(let attempt=0;attempt<3;attempt++){
  try {
   await m.evaluate(()=>(() => {const p=getCurrentPages().pop();if(p.renderFrame)p.renderFrame();else if(p.renderPreview)p.renderPreview()})());
   await m.screenshot({path});
   break;
  } catch(error) {
   if(attempt===2||!error.message.includes('timeout'))throw error;
  }
 }
 const {bitmap}=await Jimp.read(path);
 const colors=new Set();
 let dark=0,total=0;
 for(let y=Math.round(bitmap.height*.30);y<bitmap.height*.52;y+=4)
  for(let x=Math.round(bitmap.width*.06);x<bitmap.width*.94;x+=4){
   const i=(y*bitmap.width+x)*4;
   const [r,g,b]=bitmap.data.subarray(i,i+3);
   colors.add((r>>4)*256+(g>>4)*16+(b>>4));
   if(Math.max(r,g,b)<32)dark++;
   total++;
  }
 check(name+' 截图有可见场景',colors.size>=15&&dark/total<.18,{colors:colors.size,darkRatio:dark/total});
}
async function dragAtWork(label) {
 await wait(500);
 const el=await page.$('#glcanvas');
 const rect=await m.evaluate(()=>{const p=getCurrentPages().pop(),r=p.canvasRect;
  return {left:r.left,top:r.top,width:p.width,height:p.height,phi:p.workOrbit.sphere.phi};
 });
 const position=(x,y)=>({touches:[{x,y,clientX:rect.left+x,clientY:rect.top+y,pageX:rect.left+x,pageY:rect.top+y}]});
 await el.touchstart(position(8,rect.height-6));
 await el.touchmove(position(45,6));
 await el.touchend();
 await wait(240);
 const top=await m.evaluate(()=>{const p=getCurrentPages().pop();return p.workOrbit.sphere.phi;});
 if (top===rect.phi) {
  // The DevTools native canvas may ignore synthetic element touch events.
  await m.evaluate(()=>{const p=getCurrentPages().pop();const r=p.canvasRect;const at=(x,y)=>({touches:[{clientX:r.left+x,clientY:r.top+y}]});
   p.onTouchStart(at(8,p.height-6));p.onTouchMove(at(45,6));p.onTouchEnd();});
 }
 check(label+' 上拖/下拖取景保持在操作对象',await m.evaluate(initial=>{
  const p=getCurrentPages().pop(),high=p.workOrbit.sphere.phi;
  p.dragCamera(0,Number.NaN);
  const invalidIgnored=p.workOrbit.sphere.phi===high;
  p.dragCamera(-150,2400);
  const low=p.workOrbit.sphere.phi;
  const target=p.workOrbit.view.target.clone().project(p.camera);
  return high>initial&&low<initial&&invalidIgnored&&Math.abs(target.x)<.001&&Math.abs(target.y)<.001;
 },rect.phi),{wxmlDrag:top!==rect.phi});
 await shot(label==='蛋黄糊'?'yolk-tilt':'assembly-tilt');
 await tap('.hud-btn');
 check(label+' 回操作位取景恢复',await m.evaluate(initial=>{
  const p=getCurrentPages().pop();return !p.cameraMove&&p.workOrbit.sphere.phi===initial&&!p.data.viewMode&&!p.data.renderPaused&&p.webglRenderer.info.render.calls>10;
 },rect.phi));
}
async function phase(want){await until(async()=>{
 const current=(await page.data()).phase;
 if(current!==want)await m.evaluate(()=>(() => {const p=getCurrentPages().pop();if(p.renderFrame)p.renderFrame();else if(p.renderPreview)p.renderPreview()})());
 return current===want;
},want);const got=(await page.data()).phase;check('阶段 '+want,got===want,got);}
async function stir(){
 await wait(650);
 const stirResult=await m.evaluate(async()=>{
  const p=getCurrentPages().pop(); const expected=p.data.phase;
  p.advanceCamera(Date.now());
  if(p.cameraMove)p.advanceCamera(Date.now()+500);
  const center=p.getScreenCenter(p.currentBowl().group),radius=51;
  p.onTouchStart({touches:[{x:center.x+radius,y:center.y}]});
  for(let i=1;i<=118&&p.data.phase===expected;i++){
   await new Promise(r=>setTimeout(r,24));
   p.onTouchMove({touches:[{x:center.x+Math.cos(i*.12)*radius,y:center.y+Math.sin(i*.12)*radius}]});
  }
  const result={expected,actual:p.data.phase,progress:p.data.stirProgress,gesture:p.gesture&&p.gesture.kind};
  p.onTouchEnd();
  return result;
 });
 assert.notEqual(stirResult.actual,stirResult.expected,JSON.stringify(stirResult));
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
 const phaseNow=(await page.data()).phase;
 if(phaseNow.endsWith('Pipe')){
  check(phaseNow+' 袋身挤压且花嘴贴合落点',await m.evaluate(()=>{
   const p=getCurrentPages().pop(),stroke=p.creamStroke;
   if(!stroke)return false;
   stroke.release=null;stroke.lastPaint=stroke.start+130;
   p.advanceCreamStroke(stroke.start+130);
   return p.bag.visible&&p.bag.userData.pressure>.9&&p.bag.position.distanceTo(stroke.point)<.02;
  }));
 }
 check('真实蒙版覆盖率达标',(await page.data()).spreadProgress>=85,(await page.data()).spreadProgress);
}
async function place(finishing){
 await wait(700);
 return m.evaluate((isFinishing)=>{
  const p=getCurrentPages().pop();p.advanceCamera(Date.now());p.advanceCamera(Date.now()+500);
  p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld();
  const target=isFinishing?p.outer.top.smooth:p.currentTargets()[0].smooth;
  for(let i=0;i<8;i++){
   const angle=i*Math.PI/4;
   const radius=p.data.phase==='deco'?.133:.09;
   const point=p.camera.position.clone().set(Math.cos(angle)*radius,Math.sin(angle)*radius,.001);
   target.localToWorld(point);point.project(p.camera);
   const t={x:(point.x*.5+.5)*p.width,y:(-.5*point.y+.5)*p.height};
   p.onTouchStart({touches:[t]});p.onTouchEnd();
  }
  p.onTouchEnd();return isFinishing?p.data.rosetteCount:p.fruitCount;
 },finishing);
}

async function layout(label) {
 await wait(220);
 const info = await m.evaluate(() => new Promise(resolve => {
  const p=getCurrentPages().pop();
  wx.createSelectorQuery().selectAll('.stage,.canvas-viewport,.hud-top,.steps,.order-line,.hud-tip,.op-panel,.preview-page,.preview-viewport,.preview-controls,.preview-tools,.home,.footer')
   .boundingClientRect().exec(result => resolve({width:p.width,height:p.height,rect:p.canvasRect,layout:result[0]}));
 }));
 const base=info.layout.find(row=>row.top===0&&row.left===0&&row.height>400);
 const max=base?.bottom||834.4;
 check(label+' 主界面所有区块在一屏内',info.layout.every(row=>row.top>=-.5&&row.bottom<=max+1),info.layout.map(row=>({top:row.top,bottom:row.bottom,height:row.height})));
 if(info.rect)check(label+' 原生画布尺寸和触摸矩形一致',Math.abs(info.rect.height-info.height)<1);
}
async function placeRequired(kind, count, offset=0) {
 return m.evaluate(({kind,count,offset})=>{
  const p=getCurrentPages().pop();p.frameWork(false);p.scene.updateMatrixWorld(true);
  const target=kind==='fruit'?p.currentTargets()[0].smooth:p.outer.top.smooth;
  for(let i=0;i<count;i++){
   const index=i+offset;
   let x,y;
   if(kind==='fruit'){const a=index*Math.PI/2;x=Math.cos(a)*.075;y=Math.sin(a)*.075;}
   else if(kind==='flower'){x=index<2?-.116:.116;y=index%2?-.046:.046;}
   else {x=0;y=.119;}
   const point=p.camera.position.clone().set(x,y,.001);target.localToWorld(point);point.project(p.camera);
   const touch={x:(point.x*.5+.5)*p.width,y:(.5-point.y*.5)*p.height};
   p.onTouchStart({touches:[touch]});p.onTouchEnd();
  }
  return kind==='fruit'?p.data.fruitCount:kind==='flower'?p.pipeQueue.length+(p.pipeMotion?1:0):p.data.decoCount;
 },{kind,count,offset});
}
async function finishFlowers() {
 return m.evaluate(()=>{
  const p=getCurrentPages().pop();if(p.stopLoop)p.stopLoop();p.stopLoop=null;
  let observed=0;
  try {
   while(p.pipeMotion||p.pipeQueue.length){
    if(!p.pipeMotion)p.startRosette(Date.now());
    for(const ms of [100,390,640,890,1010]){
     if(!p.pipeMotion)break;
     p.pipeMotion.start=Date.now()-ms;p.renderFrame();
     if(p.bag.userData.pressure>.6)observed++;
    }
   }
   return {count:p.data.rosetteCount,hidden:!p.bag.visible,squeezed:observed>0};
  }finally{p.startRenderLoop();}
 });
}
(async()=>{
 m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});
 m.on('exception',error=>report.exceptions.push(error));
 report.device=await m.systemInfo();
 snapshot=await m.evaluate(()=>({save:wx.getStorageSync('cake_studio_save_v1'),checkpoint:wx.getStorageSync('cake_studio_checkpoint'),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));
 fs.writeFileSync(__dirname+'/save-before-v0.2.7-flow.json',JSON.stringify(snapshot,null,2));
 try {
  await m.reLaunch('/pages/home/home');
  await m.evaluate(()=>{const app=getApp();app.globalData.save={...app.globalData.save,coins:3190,completedOrders:1,starterRewardClaimed:true,starterRewardNotice:true};wx.setStorageSync('cake_studio_save_v1',JSON.stringify(app.globalData.save));});
  page=await m.reLaunch('/pages/home/home');
  check('待处理的 3000 金币通知只展示一次',(await page.data()).starterRewardNotice);
  check('通知展示时已持久化为已读',await m.evaluate(()=>!JSON.parse(wx.getStorageSync('cake_studio_save_v1')).starterRewardNotice));
  await wait(4700);check('未点知道了也会自动消失',!(await page.data()).starterRewardNotice);
  page=await m.reLaunch('/pages/home/home');
  check('返回首页不重复通知，余额不变',!(await page.data()).starterRewardNotice&&(await page.data()).coins===3190);
  await m.evaluate(()=>{
   const save={coins:10000,level:1,exp:0,unlocked:['base_round','cream_vanilla'],completedOrders:0,totalCakes:0,ratingCount:0,totalScore:0,bestScore:0,starterRewardClaimed:false,starterRewardNotice:false,owned:[],envOn:{}};
   getApp().globalData.save=save;wx.setStorageSync('cake_studio_save_v1',JSON.stringify(save));wx.removeStorageSync('cake_studio_checkpoint');
  });
  page=await m.reLaunch('/pages/home/home');await layout('首页');
  check('首页版本为 0.2.7',(await page.data()).version==='0.2.7');
  await m.screenshot({path:__dirname+'/v0.2.7-home.png'});
  await tap('.shop-enter');await usePage('pages/shop/shop');
  const products=(await page.data()).items;
  check('八款夹心都有商品图片',products.length===8&&products.every(item=>item.image));
  await tap('.try-btn[data-key="kiwi"]');await usePage('pages/kitchen/preview');
  await until(async()=>(await page.data()).ready||(await page.data()).error,'试摆加载');await wait(650);
  check('试摆自动绘出第一帧',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.ready&&!p.data.error&&p.webglRenderer.info.render.calls>10;}));
  await layout('材料试摆');
  await tap('.choice[data-key="banana"]');
  check('切换材料立即更新默认示例',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.count===1&&p.trialGroup.children[0].userData.type==='banana';}));
  await tap('.choice[data-key="kiwi"]');
  const trialState=await m.evaluate(()=>({save:wx.getStorageSync('cake_studio_save_v1'),checkpoint:wx.getStorageSync('cake_studio_checkpoint')}));
  const trialCanvas=await page.$('#preview-canvas');
  await m.evaluate(()=>{const p=getCurrentPages().pop();p.onTouchStart({touches:[{x:20,y:20}]});p.onTouchMove({touches:[{x:80,y:180}]});p.onTouchEnd({type:'touchend'});p.placeAt(.07,.03);});
  await tap('.preview-undo');
  check('蛋糕试摆可以放料、撤销并转动',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.count===1&&p.elevation>.75;}));
  await shot('trial-kiwi');
  await tap('.back-button');await usePage('pages/shop/shop');await wait(450);
  await tap('.tab[data-key="env"]');await until(async()=>(await page.data()).tab==='env','切换店铺布置');await wait(300);
  await tap('.try-btn[data-key="catCloseArt"]');await usePage('pages/kitchen/preview');
  await until(async()=>(await page.data()).ready,'挂画试挂');await wait(700);
  await layout('挂画试挂');
  check('挂画使用原照片并已经渲染',await m.evaluate(()=>{const p=getCurrentPages().pop(),art=p.decorGroup.getObjectByName('catCloseArt');return !!art&&art.children.some(child=>child.material?.map===p.decorTextures.catCloseArt)&&p.webglRenderer.info.render.calls>10;}));
  await tap('.preview-toggle');check('可以撤下对比',!(await page.data()).placed);await tap('.preview-toggle');
  await shot('trial-cat');
  check('试摆和试挂均不扣金币、不改订单断点',await m.evaluate(s=>wx.getStorageSync('cake_studio_save_v1')===s.save&&(wx.getStorageSync('cake_studio_checkpoint')||'')===(s.checkpoint||''),trialState));
  await tap('.back-button');await usePage('pages/shop/shop');
  for(const category of ['filling','deco','env']){
   await tap('.tab[data-key="'+category+'"]');
   for(const product of CATALOG.filter(item=>item.cat===category))await tap('.buy-btn[data-key="'+product.key+'"]');
  }
  const spent=CATALOG.reduce((sum,item)=>sum+item.price,0);
  check('25 件商品全部购买且扣款准确',await m.evaluate(({spent,count})=>{const s=getApp().globalData.save;return s.owned.length===count&&s.coins===10000-spent;},{spent,count:CATALOG.length}));
  await m.navigateBack();await usePage('pages/home/home');await tap('.enter');await usePage('pages/kitchen/kitchen');
  await until(async()=>(await page.data()).ready||(await page.data()).error,'厨房就绪');await wait(650);
  check('厨房正常初始化',!(await page.data()).error&&!((await page.data()).renderPaused));
  // 固定一张混合夹心订单，便于逐份核对实际落料和最终评分。
  const custom={version:2,fruit:'kiwi',fruitName:'奇异果、蜜桃果肉',fillings:[{key:'kiwi',name:'奇异果',count:2},{key:'peach',name:'蜜桃果肉',count:2}],decorations:[{key:'bunny',name:'棉花兔糖偶',count:1}],cream:'pink',creamName:'草莓粉',wish:'生日快乐',rosettes:4};
  await page.setData({order:custom});await m.evaluate(()=>getCurrentPages().pop().buildOptions());
  const order=(await page.data()).order;
  await layout('称料');await shot('kitchen');
  await tap('.order-line');check('可展开完整顾客心愿',(await page.data()).orderDetailsOpen);
  await m.screenshot({path:__dirname+'/v0.2.7-order.png'});await tap('.sheet-close');
  await tap('.hud-decor');await layout('局内背景布置');
  check('局内背景来自已购商品',(await page.data()).environmentOptions.length===5);
  await tap('.panel-close');
  for(const duration of [3350,2000,1700]){
   const el=await page.$('.op-main');await el.touchstart();await wait(duration);await el.touchend();await tap('.mini-btn.primary');
  }
  for(let i=0;i<4;i++)await tap();await tap('.mini-btn.primary');await phase('separate');
  for(let i=0;i<4;i++)await tap();await phase('yolkMix');
  await dragAtWork('蛋黄糊');await stir();await phase('whip');
  check('蛋黄糊搅拌动作确实改变工具位置',await m.evaluate(()=>{const p=getCurrentPages().pop();return p._stirMotionAngle>6&&p.whisk.position.distanceTo(p.whiskHome)>.05;}));
  await stir();await phase('foldReady');
  check('蛋白霜贴碗且直立尖角随液面升高',await m.evaluate(()=>{const p=getCurrentPages().pop(),foam=p.bowlB.contents.foam;return foam.visible&&Math.abs(foam.userData.fill.level-.066)<.0001&&p.bowlB.contents.peaks.visible&&Math.abs(p.bowlB.contents.peaks.position.y-.066)<.0001;}));
  await shot('meringue');await tap();await stir();await phase('bake');await tap();await wait(5300);await phase('nozzlePlace');
  await tap();await phase('nozzleScrew');await tap();await phase('slice');
  await tap();await until(async()=>(await page.data()).sliceCount===1,'第一刀');await tap();await phase('fill1Pipe');
  await dragAtWork('组装');
  await tap('.color-item[data-key="pink"]');
  for(let layer=1;layer<=2;layer++){
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Spread');
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Fruit');
   let offset=0;
   for(const filling of order.fillings){await tap('.op-btn[data-type="'+filling.key+'"]');await placeRequired('fruit',filling.count,offset);offset+=filling.count;}
   check('第 '+layer+' 层两种材料各 2 份',await m.evaluate(layer=>{const record=getCurrentPages().pop().fruitLayers[layer-1];return record.kiwi===2&&record.peach===2;},layer));
   await layout('第 '+layer+' 层夹心');
   await tap('.mini-btn.primary');await wait(650);
  }
  await phase('coatPipe');await paint();await tap('.mini-btn.primary');await phase('coatSpread');await paint();await tap('.mini-btn.primary');await phase('pipe');
  await placeRequired('flower',4);const flowers=await finishFlowers();check('4 朵奶油花逐朵挤压后袋子消失',flowers.count===4&&flowers.hidden&&flowers.squeezed,flowers);
  await tap();await phase('deco');
  check('只显示顾客要求的棉花兔顶饰',(await page.data()).decoOptions.length===1&&(await page.data()).decoOptions[0].key==='bunny');
  await placeRequired('decoration',1);check('棉花兔已经摆上蛋糕',(await page.data()).decoCount===1);
  await tap();await phase('write');await layout('祝福落款');
  const input=await page.$('.wish-input');await input.input(order.wish);await tap('.weigh-actions .mini-btn');await until(async()=>!(await page.data()).wishApplying,'写入祝福');
  const palette=await page.$('.palette-row');await palette.scrollTo(300,0);await tap('[data-palette="ink"][data-key="lightBlue"]');await until(async()=>!(await page.data()).wishApplying,'淡蓝字体');
  check('字体色卡可以横向滚动选择淡蓝色',(await page.data()).wishInk==='lightBlue'&&Number(await palette.property('scrollLeft'))>0);
  await tap('[data-palette="board"][data-key="ivory"]');await until(async()=>!(await page.data()).wishApplying,'铭牌颜色');
  await tap('[data-mode="cake"]');await until(async()=>!(await page.data()).wishApplying,'蛋糕表面写字');
  check('文字确实写在蛋糕表面',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.appliedWish===p.data.order.wish&&p.wishPlane.visible&&!p.chocolateBoard.visible;}));
  await tap('[data-mode="plaque"]');await wait(400);await shot('finished-cake');
  await tap('.mini-btn.primary');await phase('result');await layout('出品结算');
  const result=await page.data();report.result={score:result.score,stars:result.stars,coins:result.coinsEarned,quote:order.quote,materialValue:order.materialValue};
  check('按顾客心愿制作获得 100 分三星',result.score===100&&result.stars===3,report.result);
  check('报酬超过本单所有材料及装饰的解锁价格',result.coinsEarned>order.materialValue);
  check('首次奖励只发一次',result.starterBonus===3000&&result.totalCoins===10000-spent+result.coinsEarned+3000);
  check('结果页显示奖励后首页通知已消费',await m.evaluate(()=>!JSON.parse(wx.getStorageSync('cake_studio_save_v1')).starterRewardNotice));
  await tap('.score-link');check('七项评分均有原因',(await page.data()).scoreDetails.length===7);
  await m.screenshot({path:__dirname+'/v0.2.7-score-details.png'});await tap('.sheet-close');await shot('result');
  const coins=result.totalCoins;await m.evaluate(()=>getCurrentPages().pop().onProduce());check('重复结算不重复记账',(await page.data()).totalCoins===coins);
  await m.reLaunch('/pages/home/home');page=await m.currentPage();
  const home=await page.data();check('首页更新出品数、订单数和店铺评分',home.totalCakes===1&&home.completedOrders===1&&home.averageScore==='100.0'&&home.shopRating==='5.00');
  check('返回首页不重复出现 3000 金币通知',!home.starterRewardNotice);
  await tap('.enter');await usePage('pages/kitchen/kitchen');await until(async()=>(await page.data()).ready,'重新进入');
  check('新单回到称料且没有旧装饰',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.phase==='weigh'&&!p.decoGroup.children.length&&!p.appliedWish;}));
  check('没有捕获到运行时异常',!report.exceptions.length,report.exceptions);
  report.pass=true;
 }finally{
  if(snapshot){
   await m.reLaunch('/pages/home/home');
   await m.evaluate(s=>{getApp().globalData.save=s.globalSave;for(const [key,value] of [['cake_studio_save_v1',s.save],['cake_studio_checkpoint',s.checkpoint]]){if(value)wx.setStorageSync(key,value);else wx.removeStorageSync(key);}},snapshot);
   check('测试前金币、商品、统计及订单断点原样恢复',await m.evaluate(s=>JSON.stringify(getApp().globalData.save)===JSON.stringify(s.globalSave)&&(wx.getStorageSync('cake_studio_save_v1')||'')===(s.save||'')&&(wx.getStorageSync('cake_studio_checkpoint')||'')===(s.checkpoint||''),snapshot));
   report.saveRestored=true;
  }
 }
})().catch(error=>{report.pass=false;report.error=error.stack;console.error(error);process.exitCode=1;}).finally(async()=>{
 fs.writeFileSync(__dirname+'/verification-v0.2.7.json',JSON.stringify(report,null,2));
 if(m)await m.disconnect();
});
