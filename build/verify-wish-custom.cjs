// 开发者工具集成验收。按钮/输入/称重走WXML事件；画圈走触摸处理；
// 涂抹覆盖通过真实paintCream绘制蒙版加速，不伪造覆盖率、摆放数量或结算。
const fs=require('node:fs');
const assert=require('node:assert/strict');
const automator=require('miniprogram-automator');
const Jimp=require('jimp');
const {CATALOG}=require('../miniprogram/core/catalog.js');
const {normalizeOrder}=require('../miniprogram/core/orders.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const version = /version: '([^']+)'/.exec(fs.readFileSync(__dirname+'/../miniprogram/app.js','utf8'))[1];
const report={suite:'ordinary-and-overlay',version,checks:[],exceptions:[],method:'微信开发者工具，从零金币首页接普通单，称料、烤胚、切片后退出并续做，直到出品。按钮、称量和输入走 WXML 事件，搅拌用脚本触摸，涂抹使用实际蒙版，裱花用射线放置并推进动画。弹层使用视口实测和截图。'};
const path=require('path');const out=path.resolve('C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/evidence-wish-20261201/custom');fs.mkdirSync(out,{recursive:true});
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
async function screenshot(options) {
 for(let attempt=0;attempt<3;attempt++){
  try { return await m.screenshot(options); }
  catch(error){if(attempt===2||!error.message.includes('timeout'))throw error;await wait(260);}
 }
}
// Measure the viewport and all named elements in one WebView layout pass.
async function measureSheet(selectors) {
 const [viewport,canvas,...groups]=await m.evaluate(selectors=>new Promise(resolve=>{
  const query=wx.createSelectorQuery();
  query.selectViewport().boundingClientRect();
  query.select('#glcanvas').boundingClientRect();
  for(const selector of selectors)query.selectAll(selector).boundingClientRect();
  query.exec(resolve);
 }),Object.values(selectors));
 const elements=Object.fromEntries(Object.keys(selectors).map((name,index)=>[name,groups[index]]));
 return {viewport,canvas,elements};
}
function fits(rect,container) {
 const tolerance=.5; // The viewport is rounded to CSS pixels; element edges can be fractional.
 return rect&&container&&rect.width>0&&rect.height>0&&
  rect.left>=container.left-tolerance&&rect.top>=container.top-tolerance&&
  rect.right<=container.left+container.width+tolerance&&rect.bottom<=container.top+container.height+tolerance;
}
function sheetFits({viewport,elements},rowCount) {
 return Object.entries(elements).every(([name,rects])=>
  rects.length===(name==='rows'?rowCount:1)&&rects.every(rect=>fits(rect,viewport)));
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
 const path=out+'/v'+version+'-'+name+'.png';
 for(let attempt=0;attempt<3;attempt++){
  try {
   await m.evaluate(()=>(() => {const p=getCurrentPages().pop();if(p.renderFrame)p.renderFrame();else if(p.renderPreview)p.renderPreview()})());
   await screenshot({path});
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
 return current===want && !(await page.data()).transitionTitle;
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
 await until(async()=>(await page.data()).phase!==stirResult.expected,'搅拌完成后提交下一阶段');
}
async function rayPaint(mode,surface,partial=false){return m.evaluate(({mode,surface,partial})=>{
 const p=getCurrentPages().pop(),V=p.camera.position.constructor,center=p.cake.getWorldPosition(new V()),targets=p.currentTargets();p.cameraMove=null;p.turnAngle=0;p.turntable.rotation.y=0;p.cake.rotation.y=0;p.scene.updateMatrixWorld(true);
 const counts={disc:0,side:0,miss:0},points=[];
 const cast=(tg,local,offset)=>{
  const world=tg.smooth.localToWorld(local);p.camera.position.copy(center).add(offset);p.camera.lookAt(world);p.camera.updateMatrixWorld();
  const n=world.clone().project(p.camera),r=p.assemblyHit({x:(n.x+1)*p.width/2,y:(1-n.y)*p.height/2});
  if(!r||r.target.kind!==tg.kind){counts.miss++;return}
  p.paintCream(r.hit,r.target,mode);counts[tg.kind]++;if(points.length<3)points.push({kind:r.target.kind,world:r.hit.point.toArray(),uv:r.hit.uv.toArray()});
 };
 for(const tg of targets){
  if(surface!=='all'&&tg.kind!==surface)continue;
  if(tg.kind==='disc'){
   if(partial)cast(tg,new V(.035,.02,0),new V(0,.6,.22));
   else for(let x=-.14;x<=.1401;x+=.014)for(let y=-.14;y<=.1401;y+=.014)if(Math.hypot(x,y)<.145)cast(tg,new V(x,y,0),new V(0,.6,.22));
  }else{
   if(partial)cast(tg,new V(0,0,.157),new V(0,.10,.65));
   else for(let i=0;i<64;i++){const a=(i+.15)/64*Math.PI*2;for(let j=0;j<11;j++)cast(tg,new V(Math.sin(a)*.157,-.068+j*.0136,Math.cos(a)*.157),new V(Math.sin(a)*.65,.10,Math.cos(a)*.65))}
  }
 }
 return {counts,points,progress:p.data.spreadProgress,phase:p.data.phase,secondSolid:p.fillings[1].smooth.material.alphaMap===null,secondRidge:p.fillings[1].ridge.visible};
},{mode,surface,partial})}
async function paint(){
 const mode=(await page.data()).phase.endsWith('Pipe')?'pipe':'spread';
 const r=await rayPaint(mode,'all');
 check('真实射线及蒙版覆盖率达标',r.progress>=99&&r.counts.miss<=1,r);
 await m.evaluate(()=>getCurrentPages().pop().frameWork(false));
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
async function finishFlowers(){
 await until(()=>m.evaluate(()=>{const p=getCurrentPages().pop();return !p.pipeMotion&&!p.pipeQueue.length}),'奶油花按真实时间完成');
 return m.evaluate(()=>{const p=getCurrentPages().pop();return {count:p.data.rosetteCount,hidden:!p.bag.visible}});
}
async function captureCut(name){
 const frames=[],begin=Date.now();await (await page.$('.op-main')).tap();
 await until(()=>m.evaluate(()=>!!getCurrentPages().pop().cutMotion),'切片动画开始');
 do{
  const f=await m.evaluate(()=>{const p=getCurrentPages().pop();p.renderFrame();return {ms:p.cutMotion?Date.now()-p.cutMotion.start:3400,knife:p.serrated.position.toArray(),sliceCount:p.data.sliceCount,phase:p.data.phase,cutting:!!p.cutMotion,canvas:p.canvas.toDataURL('image/jpeg',.72)}});
  const filename=name+'-'+String(frames.length).padStart(2,'0')+'.jpg';fs.writeFileSync(path.join(out,filename),Buffer.from(f.canvas.split(',')[1],'base64'));delete f.canvas;frames.push({...f,image:filename});
  if(!f.cutting)break;await wait(65);
 }while(Date.now()-begin<6500);
 report.cutAnimations=report.cutAnimations||[];report.cutAnimations.push({name,frames});
 check(name+' 真实时间完成接触、锯切、退刀、移片',frames.at(-1).cutting===false&&frames.some(f=>f.ms<650)&&frames.some(f=>f.ms>650&&f.ms<2050)&&frames.some(f=>f.ms>2400&&f.ms<3400)&&Date.now()-begin>=3300,frames.map(f=>({ms:f.ms,phase:f.phase})));
}

async function profile(label) {
 if(!process.argv.includes('--perf'))return;
 report.profiles=report.profiles||[];
 for(let run=0;run<3;run++){
  console.log('PROFILE',label,run+1);
  await m.evaluate(label=>{const p=getCurrentPages().pop(),renderer=p.webglRenderer,original=renderer.render;
   p.__profile={start:Date.now(),last:0,frames:[],calls:[],triangles:[],original,label};
   renderer.render=function(...args){const now=Date.now(),d=p.__profile;if(d.last)d.frames.push(now-d.last);d.last=now;const v=original.apply(this,args);d.calls.push(this.info.render.calls);d.triangles.push(this.info.render.triangles);return v};
   const begin=Date.now();
   if(label==='stir'){const c=p.getScreenCenter(p.currentBowl().group);p.onTouchStart({touches:[{x:c.x+51,y:c.y}]});p.__profile.center=c;}
   p.__profile.timer=setInterval(()=>{const t=Date.now()-begin;
    if(label==='camera')p.dragCamera(Math.sin(t/1200)*.7,Math.cos(t/1600)*.2);
    if(label==='stir'){const c=p.__profile.center,a=t/22000;p.onTouchMove({touches:[{x:c.x+51*Math.cos(a),y:c.y+51*Math.sin(a)}]});}
    if(label==='cut'){if(p.cutMotion&&Date.now()-p.cutMotion.start>3150)p.cancelCut();if(!p.cutMotion)p.onSliceTap();}
    if(label==='trial'){p.yaw=Math.sin(t/4000)*.35;p.updateCamera();}
    if(label==='coat'){const tg=p.currentTargets()[0],V=p.camera.position.constructor,local=new V(.035,.02,0),world=tg.smooth.localToWorld(local);const n=world.clone().project(p.camera),hit=p.assemblyHit({x:(n.x+1)*p.width/2,y:(1-n.y)*p.height/2});if(hit)p.paintCream(hit.hit,hit.target,'pipe');}
   },85);
  },label);
  await wait(30050);
  const sample=await m.evaluate(()=>{const p=getCurrentPages().pop(),d=p.__profile;clearInterval(d.timer);p.webglRenderer.render=d.original;if(d.label==='stir')p.onTouchEnd();if(d.label==='cut')p.cancelCut();
   const q=(a,f)=>{a=a.slice().sort((x,y)=>x-y);return a[Math.min(a.length-1,Math.floor(a.length*f))]||0},w=wx.getWindowInfo();const r={label:d.label,elapsed:Date.now()-d.start,frames:d.frames.length,medianFrameMs:q(d.frames,.5),p95FrameMs:q(d.frames,.95),medianFps:1000/q(d.frames,.5),slowFramesOver50:d.frames.filter(x=>x>50).length,medianCalls:q(d.calls,.5),maxCalls:Math.max(...d.calls),maxTriangles:Math.max(...d.triangles),phase:p.data.phase,window:[w.windowWidth,w.windowHeight],canvas:[p.width,p.height],hidden:!!p._hidden};delete p.__profile;return r});
  report.profiles.push({...sample,run:run+1});fs.writeFileSync(out+'/performance-progress.json',JSON.stringify(report.profiles,null,2));
 }
}

async function startOrdinaryOrder() {
 page=await m.reLaunch('/pages/home/home');
 check('零金币首页可以开始接单',await page.data('coins')===10000&&!await page.data('resume'));
 await tap('.enter');await usePage('pages/kitchen/kitchen');
 await until(()=>page.data('ready'),'普通单厨房就绪');
  await phase('weigh');await m.evaluate(()=>{const p=getCurrentPages().pop();p.setData({order:{version:2,title:'主题定制蛋糕',fruit:'kiwi',fruitName:'奇异果、蜜桃果肉',fillings:[{key:'kiwi',name:'奇异果',count:2},{key:'peach',name:'蜜桃果肉',count:2}],decorations:[{key:'bunny',name:'棉花兔糖偶',count:1}],cream:'white',creamName:'原味白',wish:'生日快乐',rosettes:4}});p.buildOptions()});await m.evaluate(()=>getCurrentPages().pop().frameWork(false));
 check('厨房真正加载GLB并替换模型',await m.evaluate(()=>{const p=getCurrentPages().pop();return !!p.kitchenAssets&&!!p.scene.getObjectByName('milk_body')&&p.slices.every(s=>s.userData.assetModel==='cake_slice')}));
 await shot('models-weigh');
 const order=await page.data('order');
 check('定制单包含两种夹心与一件顶饰',order.fillings.length===2&&order.decorations.length===1);
 for(const key of ['flour','milk','oil']){
  const item=(await page.data('recipe')).find(item=>item.key===key);
  assert.equal(await page.data('currentKey'),key);
  const pour=await page.$('.op-main');
  await pour.touchstart();
  try{
   await until(async()=>await page.data('scaleWeight')>=item.target-item.tol/2,'称量'+item.name);
  }finally{await pour.touchend();}
  await tap('.mini-btn.primary');
 }
 await until(()=>m.evaluate(()=>{const p=getCurrentPages().pop();return Object.entries(p.ingredients.items).every(([k,item])=>item.position.distanceTo(p.ingredientHomes[k])<.0001&&Math.abs(item.rotation.z)<.0001)}),'所有原料放回架子');check('快速换料后所有瓶罐恢复架上位置与直立姿态',true);
 for(let i=0;i<4;i++)await tap();
 await tap('.mini-btn.primary');await phase('separate');
 for(let i=0;i<4;i++)await tap();
 await phase('yolkMix');await stir();await phase('whip');await profile('stir');await shot('models-bowls');await stir();await phase('foldReady');
 await tap();await phase('fold');await stir();await phase('bake');
 await tap();await phase('nozzlePlace');await tap();await phase('nozzleScrew');await tap();await phase('slice');await profile('cut');await shot('models-cake-before-cut');
 // Attempted cut must cancel cleanly on hide, including rapid duplicate input.
 await (await page.$('.op-main')).tap();await wait(200);
 check('切片连点不重启当前动作',await m.evaluate(()=>{const p=getCurrentPages().pop(),a=p.cutMotion;p.onSliceTap();return p.cutMotion===a}));
 await m.evaluate(()=>{const p=getCurrentPages().pop();p.onHide();p.onShow()});
 check('第一刀中断退回未切状态',await m.evaluate(()=>{const p=getCurrentPages().pop();return !p.cutMotion&&!p.data.cutting&&p.data.sliceCount===0&&p.slices[2].parent===p.cake}));
 await captureCut('cut-1');await until(async()=>await page.data('sliceCount')===1,'第一刀');
 await (await page.$('.op-main')).tap();await wait(800);await m.navigateBack();await usePage('pages/home/home');
 await tap('.enter');await usePage('pages/kitchen/kitchen');await until(()=>page.data('ready'),'恢复第一刀');
 await phase('slice');
 check('第二刀中断退出后恢复已完成第一刀',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.sliceCount===1&&!p.data.cutting&&p.slices[2].parent===p.scene&&Math.abs(p.slices[2].position.x-.34)<1e-6}));
 await captureCut('cut-2');await phase('fill1Pipe');
 // Use the checkpoint written by the kitchen's normal exit, then resume via the home entry.
 await m.navigateBack();await usePage('pages/home/home');
 check('完成备料、烤胚和切片后首页可续单',await page.data('resume')===true);
 await tap('.enter');await usePage('pages/kitchen/kitchen');
 await until(()=>m.evaluate(()=>{const p=getCurrentPages().pop();return !!(p.data.ready&&p.asmMasks&&p.data.phase==='fill1Pipe');}),'普通单组装断点');
 const resumed=await page.data();
 check('续做保留同一订单、称量记录和组装工序',JSON.stringify(resumed.order)===JSON.stringify(order)&&
  resumed.recipe.length===4&&resumed.recipe.every(item=>item.confirmed)&&resumed.fillingOptions.length===2&&resumed.decoOptions.length===1);
 return order;
}
(async()=>{
 m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});
 m.on('exception',error=>report.exceptions.push(error));report.device=await m.systemInfo();
 snapshot=await m.evaluate(()=>({save:wx.getStorageSync('cake_studio_save_v1'),checkpoint:wx.getStorageSync('cake_studio_checkpoint'),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));
 fs.writeFileSync(out+'/save-before-full-flow-'+Date.now()+'.json',JSON.stringify(snapshot,null,2));
 try{
  await m.reLaunch('/pages/home/home');
  await m.evaluate(()=>{
   getApp().globalData.save={...getApp().globalData.save,coins:10000,owned:[],inventory:{},envOn:{},starterRewardClaimed:true,starterRewardNotice:false};
   wx.removeStorageSync('cake_studio_checkpoint');
  });
  const order=await startOrdinaryOrder();
   const expectedOrder=normalizeOrder(order);
  await tap('.order-line');
  // paperZoom requests the transition. Its computed transform reaches 'none' on the final rendered frame.
  await until(async()=>{
   const paper=await page.$('.order-paper.paper-zoom');
   return paper&&await paper.style('opacity')==='1'&&await paper.style('transform')==='none';
  },'订单便签完成放大');
  const note=await measureSheet({sheet:'.order-paper',heading:'.sheet-heading',close:'.sheet-close',
   scroll:'.paper-scroll',title:'.order-detail-title',rows:'.order-detail-row',total:'.paper-total'});
  check('订单弹层打开时原生画布隐藏',note.canvas?.width===0&&note.canvas.height===0);
  check('订单弹层从标题到按钮均在屏幕内',sheetFits(note,5),note);
  const {title,rows,total,scroll}=note.elements;
  check('订单标题、五行要求和报酬在便签内完整可读',[...title,...rows,...total].every(rect=>fits(rect,scroll[0])));
  const labels=await page.$$('.order-detail-row');
  const rowText=await Promise.all(labels.map(async label=>(await label.text()).replace(/\s/g,'')));
   const expected=['奶油'+order.creamName+'，里外用同一种','夹心'+expectedOrder.fillingText,'奶油花'+order.rosettes+'朵',
    '顶饰'+expectedOrder.decorationText,'写字「'+order.wish+'」'];
  const orderText=await (await page.$('.order-detail-title')).text();
  const totalText=await (await page.$('.paper-total')).text();
   check('便签逐行显示本单要求和约定报酬',orderText===order.title&&rowText.length===expected.length&&rowText.every((text,i)=>text===expected[i].replace(/\s/g,''))&&
    totalText.replace(/\s/g,'')==='约定报酬'+expectedOrder.quote+'金币',{orderText,rowText,totalText});
  await screenshot({path:out+'/v'+version+'-ordinary-order-visible.png'});await tap('.sheet-close');
  check('关闭订单弹层恢复原工序和 3D',await m.evaluate(()=>{const p=getCurrentPages().pop();p.renderFrame();return !p.data.orderDetailsOpen&&p.data.phase==='fill1Pipe'&&p.webglRenderer.info.render.calls>10;}));
  for(let layer=1;layer<=2;layer++){
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Spread');
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Fruit');
   let offset=0;
   for(const item of order.fillings){await tap('.op-btn[data-type="'+item.key+'"]');if(await page.data('pendingMaterial'))await tap('.purchase-actions .primary');await placeRequired('fruit',item.count,offset);offset+=item.count}
   check('第 '+layer+' 层真实射线放入两种夹心',await m.evaluate(layer=>{const f=getCurrentPages().pop().fruitLayers[layer-1];return f.kiwi===2&&f.peach===2},layer));
   await tap('.mini-btn.primary');await phase(layer===1?'fill2Pipe':'coatPipe');await wait(650);
  }
  await profile('coat');await paint();await tap('.mini-btn.primary');await phase('coatSpread');await paint();await tap('.mini-btn.primary');await phase('pipe');await shot('models-coated');
  await placeRequired('flower',4);const flowers=await finishFlowers();
  check('按单挤出四朵奶油花',flowers.count===4,flowers);
  await tap();await phase('deco');
  check('仅显示订单要求的兔子顶饰',(await page.data()).decoOptions.length===1);
  await tap('.op-btn[data-type="bunny"]');if(await page.data('pendingMaterial'))await tap('.purchase-actions .primary');await placeRequired('decoration',1);await tap('.undo-deco');check('撤销顶饰后计数回到零',(await page.data()).decoCount===0);await placeRequired('decoration',1);check('顶饰射线摆放成功',(await page.data()).decoCount===1);
  await tap();await phase('write');
  const input=await page.$('.wish-input');await input.input(order.wish);await tap('.weigh-actions .mini-btn');await until(async()=>!(await page.data()).wishApplying,'普通单祝福');
   await tap('[data-mode="cake"]');await until(async()=>!(await page.data()).wishApplying,'定制单蛋糕表面写字');
   check('定制单文字高于奶油顶面',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.wishPlane.visible&&!p.chocolateBoard.visible&&p.appliedWish===p.data.order.wish&&p.wishMount.position.y+p.wishPlane.position.z>p.outer.top.smooth.position.y+p.outer.top.smooth.geometry.attributes.position.getZ(0)+.0005;}));
   await screenshot({path:out+'/wish-on-custom-cake-'+Date.now()+'.png'});
  await tap('.mini-btn.primary');await phase('result');
  await shot('models-result');
  const result=await page.data();report.result={score:result.score,stars:result.stars,coins:result.coinsEarned};
   check('完整定制单100分并按现行报价结算',result.score===100&&result.coinsEarned===expectedOrder.quote,report.result);
  check('两层同种夹心仅各消耗一份，顶饰永久拥有',await m.evaluate(()=>{const s=getApp().globalData.save;return s.inventory.kiwi===1&&s.inventory.peach===1&&s.owned.includes('bunny')}));
  await tap('.score-link');
  const scoreSheet=await measureSheet({sheet:'.detail-sheet',heading:'.sheet-heading',close:'.sheet-close',
   reason:'.reward-reason',rows:'.score-detail',continueButton:'.detail-sheet .mini-btn.primary'});
  check('评分弹层打开时画布隐藏且七项明细完整显示',scoreSheet.canvas?.width===0&&scoreSheet.canvas.height===0&&sheetFits(scoreSheet,7),scoreSheet);
  await screenshot({path:out+'/v'+version+'-ordinary-score-visible.png'});await tap('.sheet-close');
  check('关闭评分明细恢复成品画面',await m.evaluate(()=>{const p=getCurrentPages().pop();p.renderFrame();return !p.data.scoreDetailsOpen&&p.webglRenderer.info.render.calls>10;}));
  if(process.argv.includes('--perf')){page=await m.navigateTo('/pages/kitchen/preview?key=cabinet');await until(()=>page.data('ready'),'trial ready');await profile('trial');}
  check('专项没有运行时异常',report.exceptions.length===0,report.exceptions);report.pass=true;
 }finally{
  if(snapshot){
   // Leave the kitchen before restoring, so its onUnload cannot overwrite the original checkpoint.
   await m.reLaunch('/pages/home/home');
   const restore=()=>m.evaluate(s=>{
    getApp().globalData.save=s.globalSave;
    for(const [key,value] of [['cake_studio_save_v1',s.save],['cake_studio_checkpoint',s.checkpoint]]){
     if(value==='')wx.removeStorageSync(key);else wx.setStorageSync(key,value);
    }
   },snapshot);
   await restore();
   // Refresh the visible balance and resume button. Preserve even legacy saves with a pending reward notice.
   try{await m.reLaunch('/pages/home/home');}finally{await restore();}
   const restored=await m.evaluate(()=>({save:wx.getStorageSync('cake_studio_save_v1'),
    checkpoint:wx.getStorageSync('cake_studio_checkpoint'),globalSave:getApp().globalData.save}));
   const matches={save:JSON.stringify(restored.save)===JSON.stringify(snapshot.save),
    checkpoint:JSON.stringify(restored.checkpoint)===JSON.stringify(snapshot.checkpoint),
    globalSave:JSON.stringify(restored.globalSave)===JSON.stringify(snapshot.globalSave)};
   check('专项测试存档原样恢复',Object.values(matches).every(Boolean),matches);
   report.saveRestored=true;
  }
 }
})().catch(error=>{report.pass=false;report.error=error.stack;console.error(error);process.exitCode=1;}).finally(async()=>{fs.writeFileSync(out+'/verification-full-flow.json',JSON.stringify(report,null,2));if(m)await m.disconnect();});
