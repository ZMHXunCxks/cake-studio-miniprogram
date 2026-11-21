// 开发者工具集成验收。按钮/输入/称重走WXML事件；画圈走触摸处理；
// 涂抹覆盖通过真实paintCream绘制蒙版加速，不伪造覆盖率、摆放数量或结算。
const fs=require('node:fs');
const assert=require('node:assert/strict');
const automator=require('miniprogram-automator');
const Jimp=require('jimp');
const {CATALOG}=require('../miniprogram/core/catalog.js');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const report={version:'0.2.6',checks:[],exceptions:[],method:'WeChat DevTools; WXML tap/input/drag, scripted circular touch and real mask drawing/raycast placement; screenshot and WebGL frame validation.'};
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
 const el=await page.$(selector);assert.ok(el,selector);await el.tap();await wait(170);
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
 const path=__dirname+'/v0.2.6-'+name+'.png';
 for(let attempt=0;attempt<3;attempt++){
  try {
   await m.evaluate(()=>getCurrentPages().pop().renderFrame());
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
 if(current!==want)await m.evaluate(()=>getCurrentPages().pop().renderFrame());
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
(async()=>{
 m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});
 m.on('exception',e=>report.exceptions.push(e));
 try{
  snapshot=await m.evaluate(()=>({
   save:wx.getStorageSync('cake_studio_save_v1'),
   checkpoint:wx.getStorageSync('cake_studio_checkpoint'),
   globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))
  }));
  fs.writeFileSync(__dirname+'/save-before-v0.2.6.json',JSON.stringify(snapshot,null,2));
  await m.reLaunch('/pages/home/home');
  await m.evaluate(()=>{
   const app=getApp(),save=app.globalData.save;
   app.globalData.save={...save,coins:10000,completedOrders:0,starterRewardClaimed:false,starterRewardNotice:false,owned:[],envOn:{}};
   wx.removeStorageSync('cake_studio_checkpoint');
  });
  page=await m.reLaunch('/pages/home/home');
  await page.waitFor(350);
  check('首页显示 0.2.6',(await page.data()).version==='0.2.6');
  await tap('.shop-enter');await usePage('pages/shop/shop');
  for(const category of ['env','deco','filling']){
   await tap('.tab[data-key="'+category+'"]');
   const visible=await page.data();
   check(category+' 分类所有商品都有图片',visible.items.length===CATALOG.filter(item=>item.cat===category).length&&visible.items.every(item=>item.image));
   if(category==='deco')await wait(1600);
   if(category==='deco')await m.screenshot({path:__dirname+'/v0.2.6-shop.png'});
   for(const item of CATALOG.filter(item=>item.cat===category))await tap('.buy-btn[data-key="'+item.key+'"]');
  }
  const spent=CATALOG.reduce((total,item)=>total+item.price,0);
  check('商城购买全部商品并准确扣款',await m.evaluate(cost=>{
   const s=JSON.parse(wx.getStorageSync('cake_studio_save_v1'));
   return s.coins===10000-cost&&s.owned.length===19;
  },spent));
  await m.navigateBack();await usePage('pages/home/home');
  await tap('.enter');await usePage('pages/kitchen/kitchen');
  await until(async()=> (await page.data()).ready||(await page.data()).error,'厨房初始化');
  await wait(900);
  const initial=await m.evaluate(()=>{const p=getCurrentPages().pop();return {ready:p.data.ready,error:p.data.error,wall:p._wallTextureStatus,fruit:!!p.fruitAtlas,photos:Object.keys(p.decorTextures||{}).length};});
  check('首页进入厨房分包，3D 与水果图集就绪',initial.ready&&!initial.error&&initial.wall==='ready'&&initial.fruit&&initial.photos===3,initial);
  await tap('.hud-decor');
  const environment=await page.$('.decor-action[data-key="wallArt"]');
  check('局内列出全部已购背景装饰',(await page.data()).environmentOptions.length===5&&!!environment);
  await tap('.decor-action[data-key="wallArt"]');
  check('局内撤下挂画并同步商城存档',await m.evaluate(()=>{
   const p=getCurrentPages().pop(),s=JSON.parse(wx.getStorageSync('cake_studio_save_v1'));
   return s.envOn.wallArt===false&&!p.decorGroup.getObjectByName('wallArt');
  }));
  await tap('.decor-action[data-key="wallArt"]');
  check('局内重新布置生效',await m.evaluate(()=>{
   const p=getCurrentPages().pop();
   return ['wallArt','bunting','cabinet','catCloseArt','catLoungeArt'].every(key=>p.decorGroup.getObjectByName(key));
  }));
  for(const key of ['catCloseArt','catLoungeArt']){
   await tap('.decor-preview[data-key="'+key+'"]');
   await wait(500);
   check(key+' 使用提供的原照片并挂在空白墙上',await m.evaluate(key=>{
    const p=getCurrentPages().pop(),art=p.decorGroup.getObjectByName(key);
    return art.children.some(child=>child.material&&child.material.map===p.decorTextures[key])&&
     art.userData.wallBounds.top<1.55&&Math.abs(art.position.x)>1;
   },key));
   await shot(key);
  }
  await tap('.panel-close');
  await tap('.hud-decor');
  await shot('background-decor');
  await tap('.panel-close');
  check('关闭装饰面板回到工序',!(await page.data()).decorPanelOpen&&(await page.data()).phase==='weigh');
  for(const duration of [3450,2100,1800]){
   const el=await page.$('.op-main');await el.touchstart();await wait(duration);await el.touchend();await tap('.mini-btn.primary');
  }
  for(let i=0;i<4;i++)await tap();await tap('.mini-btn.primary');await phase('separate');
  for(let i=0;i<4;i++)await tap();await phase('yolkMix');
  await dragAtWork('蛋黄糊');
  await stir();await phase('whip');
  check('蛋黄糊高度和半径处在碗内',await m.evaluate(()=>{
   const p=getCurrentPages().pop(),mesh=p.bowlA.contents.yolkBatter;
   const positions=mesh.geometry.attributes.position;
   for(let i=0;i<positions.count;i++){
    const y=positions.getY(i),r=Math.hypot(positions.getX(i),positions.getZ(i));
    const max=y<.022?.045+(.075-.045)*(y-.004)/.018:.075+(.098-.075)*(y-.022)/.028;
    if(r>max-.002||y>.050||!mesh.visible)return false;
   }return true;
  }));await stir();await phase('foldReady');
  await tap();await stir();await phase('bake');
  check('温柔翻拌未严重消泡',(await page.data()).defoam<5,(await page.data()).defoam);
  await tap();await wait(5300);await phase('nozzlePlace');
  await tap();await phase('nozzleScrew');await tap();await phase('slice');
  await m.evaluate(()=>{const p=getCurrentPages().pop(),tick=p.advanceCut;
    p.advanceCut=function(now){const a=this.cutMotion,elapsed=now-a.start;
      tick.call(this,now);
      if(a.index===2 && elapsed>450 && elapsed<1300)this.observedSaw=
        this.slices[2].parent===this.cake && this.serrated.position.distanceTo(this.serratedHome)>.03;
    };});
  await tap();await until(async()=>(await page.data()).sliceCount===1,'切一刀');
  check('锯切期间胚片仍在原位',await m.evaluate(()=>!!getCurrentPages().pop().observedSaw));
  await tap();await phase('fill1Pipe');
  await dragAtWork('组装');
  const order=(await page.data()).order;
  const wrongCream=order.cream==='blue'?'pink':'blue';
  await tap('.color-item[data-key="'+wrongCream+'"]');await paint();
  await tap('.color-item[data-key="'+order.cream+'"]');await tap('.mini-btn.primary');
  check('错色不能改染或推进',(await page.data()).appliedCream===wrongCream&&(await page.data()).phase==='fill1Pipe');
  await tap('.clear-btn');await until(async()=>!(await page.data()).appliedCream,'刮除奶油');
  check('刮净后覆盖清零',(await page.data()).spreadProgress===0&&!(await page.data()).appliedCream);
  await tap('.color-item[data-key="'+order.cream+'"]');
  check('手动环绕可接管镜头',await m.evaluate(()=>{const p=getCurrentPages().pop(),old=p.camera.position.clone();
   p.onTouchStart({touches:[{x:2,y:2}]});p.onTouchMove({touches:[{x:82,y:2}]});p.onTouchEnd();
   const changed=p.camera.position.distanceTo(old)>.01&&!p.cameraMove;p.onResetView();return changed;}));
  for(let layer=1;layer<=2;layer++){
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Spread');
   await paint();await tap('.mini-btn.primary');await phase('fill'+layer+'Fruit');
   if(layer===1){
    await tap('.op-btn[data-type="'+(order.fruit==='mango'?'blueberry':'mango')+'"]');
    await place(false);await tap('.mini-btn.primary');await phase('fill1Fruit');
    await tap('.op-btn[data-type="'+order.fruit+'"]');
    await m.evaluate(()=>{const p=getCurrentPages().pop();const target=p.currentTargets()[0].smooth;
      const v=p.camera.position.clone().set(0,0,.001);target.localToWorld(v);v.project(p.camera);
      const t={x:(.5+v.x*.5)*p.width,y:(.5-v.y*.5)*p.height};p.onTouchStart({touches:[t]});p.onTouchEnd();});
    await tap('.clear-btn');await until(async()=>(await page.data()).fruitCount===1,'取走错料');check('只取走错料，保留一份正确夹心',(await page.data()).fruitCount===1);
   }
   await tap('.op-btn[data-type="'+order.fruit+'"]');
   check('射线摆放夹心水果 '+layer,await place(false)>=4);
   if(layer===1)await m.evaluate(()=>{
    const p=getCurrentPages().pop(),original=p.workView;
    p.observedSecondFocus=[];
    p.workView=function(){
     const view=original.call(this);
     if(this.data.phase==='fill2Pipe'){
      const expected=this.cake.localToWorld(this.camera.position.clone().set(0,this.SLICE_H*2+.004,0));
      this.observedSecondFocus.push(view.target.distanceTo(expected));
     }
     return view;
    };
   });
   await tap('.mini-btn.primary');await wait(650);
   if(layer===1){
    await m.evaluate(()=>{const p=getCurrentPages().pop();p.renderFrame();p.advanceCamera(Date.now()+500);});
    check('第二层开始时镜头已对准蛋糕',await m.evaluate(()=>{
     const p=getCurrentPages().pop(),view=p.workView(),target=view.target.clone().project(p.camera);
     return p.observedSecondFocus.length>0&&p.observedSecondFocus.every(error=>error<.00001)&&
      Math.abs(target.x)<.005&&Math.abs(target.y)<.005;
    }));
    await shot('second-filling');
   }
  }
  await phase('coatPipe');await paint();await tap('.mini-btn.primary');await phase('coatSpread');
  await paint();await tap('.mini-btn.primary');await phase('pipe');
  await m.evaluate(()=>{
   const p=getCurrentPages().pop(),advance=p.advanceRosette;
   p.pipeFrames={};p.advanceRosette=function(now){
    const a=this.pipeMotion;
    const info=this.pipeFrames[a.rosette.id]||(this.pipeFrames[a.rosette.id]={visible:false,growing:false,hidden:false,squeezed:false});
    advance.call(this,now);
    if(this.bag.visible)info.visible=true;
    if(this.bag.userData.pressure>.6)info.squeezed=true;
    if(a.rosette.visible&&a.rosette.scale.y>0&&a.rosette.scale.y<1)info.growing=true;
    if(!this.bag.visible)info.hidden=true;
   };
  });
  const animation=await m.evaluate(async()=>{
   const p=getCurrentPages().pop();
   const previousLoop=p.stopLoop;
   if(previousLoop){previousLoop();p.stopLoop=null;}
   // Step actual render frames while the simulator window is background-throttled.
   try {
    p.advanceCamera(Date.now()+500);
    const target=p.outer.top.smooth;
    for(let i=0;i<8;i++){
     const angle=i*Math.PI/4;
     const v=p.camera.position.clone().set(Math.cos(angle)*.09,Math.sin(angle)*.09,.001);
     target.localToWorld(v);v.project(p.camera);
     const t={x:(.5+v.x*.5)*p.width,y:(.5-v.y*.5)*p.height};
     p.onTouchStart({touches:[t]});p.onTouchEnd();
    }
    const queued=p.pipeQueue.length+(p.pipeMotion?1:0);
    while(p.pipeMotion||p.pipeQueue.length){
     if(!p.pipeMotion)p.startRosette(Date.now());
     const start=p.pipeMotion.start;
     for(const ms of [100,390,640,890,1010]){
      p.pipeMotion.start=Date.now()-ms;
      p.renderFrame();
     }
    }
    return {queued,count:p.data.rosetteCount};
   } finally {
    p.startRenderLoop();
   }
  });
  check('通过射线排队逐朵挤花',animation.queued>=4&&animation.queued===animation.count,animation);
  await until(async()=> (await page.data()).rosetteCount>=4&&!(await page.data()).pipeBusy,'挤花队列完成');
  check('每朵奶油花都有进场、挤压生长和离场',await m.evaluate(()=>{
   const p=getCurrentPages().pop(),flowers=Object.values(p.pipeFrames);
   return !p.bag.visible&&flowers.length===p.data.rosetteCount&&flowers.every(f=>f.visible&&f.growing&&f.hidden&&f.squeezed);
  }),(await page.data()).rosetteCount);
  await tap();await phase('deco');
  check('商城小熊已可用于蛋糕装饰',(await page.data()).decoOptions.some(item=>item.key==='figure'));
  await tap('.op-btn[data-type="strawberry"]');await place(true);
  check('蛋糕水果实际引用生成的图集',await m.evaluate(()=>{
   const p=getCurrentPages().pop();
   let found=false; p.decoGroup.traverse(node=>{
    const materials=Array.isArray(node.material)?node.material:[node.material];
    if(materials.some(material=>material&&material.map===p.fruitAtlas))found=true;
   });
   return found;
  }));
  await tap('.op-btn[data-type="candle"]');
  await m.evaluate(()=>{const p=getCurrentPages().pop(),target=p.outer.top.smooth;
    for(let i=0;i<6;i++){
      const a=.5+i*Math.PI/3;const v=p.camera.position.clone().set(.125*Math.cos(a),.125*Math.sin(a),.001);
      target.localToWorld(v);v.project(p.camera);const t={x:(.5+v.x*.5)*p.width,y:(.5-v.y*.5)*p.height};
      p.onTouchStart({touches:[t]});p.onTouchEnd();
    }});
  check('顶面已摆水果与蜡烛',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.decoGroup.children.some(c=>c.userData.restY!=null)&&p.decoGroup.children.some(c=>c.children.some(o=>o.material && o.material.color && o.material.color.getHex()===0xffc24a));}));
  check('所有新糖偶与插牌都已解锁',(await page.data()).decoOptions.filter(item=>CATALOG.some(product=>product.cat==='deco'&&product.key===item.key)).length===12);
  const topperChecks=await m.evaluate(()=>{
   const p=getCurrentPages().pop(),data=[];
   const originalChildren=p.decoGroup.children.slice();
   const originalCount=p.data.decoCount;
   for(const child of originalChildren)p.decoGroup.remove(child);
   const smooth=p.outer.top.smooth;
   p.scene.updateMatrixWorld(true);
   const world=p.camera.position.clone().set(.125,.020,.001);
   smooth.localToWorld(world);world.project(p.camera);
   const touch={x:(.5+world.x*.5)*p.width,y:(.5-world.y*.5)*p.height};
   for(const option of p.data.decoOptions.filter(option=>!p.data.fillingOptions.some(item=>item.key===option.key)&&option.key!=='candle')){
    p.setData({decoType:option.key});
    p.finishingTouch(touch);
    const model=p.decoGroup.children[p.decoGroup.children.length-1];
    data.push({key:option.key,placed:!!model,children:model&&model.children.length});
    if(model){
     p.decoGroup.remove(model);
     model.traverse(object=>{
      if(object.geometry)object.geometry.dispose();
      const materials=Array.isArray(object.material)?object.material:[object.material];
      materials.filter(Boolean).forEach(material=>material.dispose());
     });
    }
   }
   for(const child of originalChildren)p.decoGroup.add(child);
   p.setData({decoCount:originalCount});
   return data;
  });
  check('12 款蛋糕装饰都能通过真实落点放上蛋糕',topperChecks.length===12&&topperChecks.every(item=>item.placed&&item.children>0),topperChecks);
  const hero=await m.evaluate(()=>{
   const p=getCurrentPages().pop(),smooth=p.outer.top.smooth;
   const point=p.camera.position.clone().set(.116,-.052,.001);
   smooth.localToWorld(point);
   const local=p.decoGroup.worldToLocal(point.clone());
   for(const child of p.decoGroup.children.slice()){
    if(!child.userData.isRosette&&Math.hypot(child.position.x-local.x,child.position.z-local.z)<.055)p.decoGroup.remove(child);
   }
   point.project(p.camera);p.setData({decoType:'nailong'});
   p.finishingTouch({x:(.5+point.x*.5)*p.width,y:(.5-point.y*.5)*p.height});
   return p.decoGroup.children.some(item=>item.userData.type==='nailong');
  });
  check('奶龙糖偶实际摆在成品上',hero);
  await tap();await phase('write');
  const input=await page.$('.wish-input');await input.input(order.wish+'平安喜乐');
  await tap('.weigh-actions .mini-btn');await wait(350);
  check('八字祝福写入巧克力牌',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.chocolateBoard.visible&&p.appliedWish.length===8;}));
  await tap('[data-palette="ink"][data-key="black"]');
  await tap('[data-palette="board"][data-key="ivory"]');
  await until(async()=> !(await page.data()).wishApplying,'更新文字颜色');
  check('字体与铭牌颜色使用局内选择',await m.evaluate(()=>{
   const p=getCurrentPages().pop(),ctx=p.wishPlane.material.map.image.getContext('2d');
   return p.data.wishInk==='black'&&p.data.wishBoard==='ivory'&&ctx.fillStyle==='#171717'&&p.chocolateBoard.material.color.getHex()===0xb48458;
  }));
  await tap('.wish-modes [data-mode="cake"]');await until(()=>m.evaluate(()=>!getCurrentPages().pop().chocolateBoard.visible),'切换到蛋糕表面写字');check('可直接写上蛋糕',await m.evaluate(()=>{const p=getCurrentPages().pop();return !p.chocolateBoard.visible&&p.wishPlane.visible;}));
  const unobstructed=()=>m.evaluate(()=>{const p=getCurrentPages().pop(),face=p.wishPlane;
    p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld();
    for(let x=-.078;x<=.080;x+=.012)for(const y of [-.010,0,.010]){
      const v=p.camera.position.clone().set(x,y,0);face.localToWorld(v);
      const distance=v.distanceTo(p.camera.position);v.project(p.camera);p.raycaster.setFromCamera(v,p.camera);
      if(p.raycaster.intersectObjects(p.decoGroup.children,true).some(hit=>hit.distance<distance))return false;
    }return true;
  });
  check('蛋糕表面文字无遮挡',await unobstructed());
  await tap('.wish-modes [data-mode="plaque"]');await wait(1800);
  check('铭牌文字无遮挡',await unobstructed());
  await shot('finished-cake');
  await tap('.mini-btn.primary');await phase('result');
  const result=await page.data();report.result={score:result.score,coins:result.coinsEarned,stars:result.stars};
  check('出品后所有步骤完成',result.stages.every(s=>s.state==='done'));
  check('结算成功',result.coinsEarned>0,report.result);
  check('首次完成额外发放 3000 金币并显示初始奖励',result.starterBonus===3000&&result.totalCoins===10000-spent+result.coinsEarned+3000);
  check('奖励已和领取标记一起保存',await m.evaluate(()=>{
   const save=JSON.parse(wx.getStorageSync('cake_studio_save_v1'));
   return save.starterRewardClaimed&&save.starterRewardNotice&&save.completedOrders===1;
  }));
  await shot('result');
  const coins=result.totalCoins;await m.evaluate(()=>getCurrentPages().pop().onProduce());
  check('重复出品不重复奖励',(await page.data()).totalCoins===coins);
  await tap();await phase('weigh');
  check('新订单不残留花朵或祝福',await m.evaluate(()=>{const p=getCurrentPages().pop();return p.decoGroup.children.length===0&&!p.wishPlane.visible&&!p.settled;}));
  const modelCount=await m.evaluate(()=>{
   const p=getCurrentPages().pop();
   return p.data.decoOptions.length;
  });
  check('新订单继续保留商城解锁',modelCount===18,modelCount);
  check('无捕获到的运行时异常',report.exceptions.length===0,report.exceptions);
  report.pass=true;
 }catch(err){
  console.log('FAILURE_STATE',await m.evaluate(()=>{const p=getCurrentPages().pop();return {phase:p.data.phase,
    tip:p.data.tip,appliedCream:p.data.appliedCream,materialNote:p.data.materialNote,rework:p.data.reworking,
    progress:p.data.spreadProgress,fruitCount:p.data.fruitCount,fps:p.data.fps,cutting:p.data.cutting};}));
  throw err;
 }finally{
  if(snapshot){
   await m.reLaunch('/pages/home/home');
   await m.evaluate(s=>{
    getApp().globalData.save=s.globalSave;
    for(const pair of [['cake_studio_save_v1',s.save],['cake_studio_checkpoint',s.checkpoint]]){
     if(pair[1])wx.setStorageSync(pair[0],pair[1]);else wx.removeStorageSync(pair[0]);
    }
   },snapshot);
   check('结算存档及进度原样恢复',await m.evaluate(s=>
    JSON.stringify(getApp().globalData.save)===JSON.stringify(s.globalSave)&&
    (wx.getStorageSync('cake_studio_save_v1')||'')===(s.save||'')&&
    (wx.getStorageSync('cake_studio_checkpoint')||'')===(s.checkpoint||''),snapshot));
   report.saveRestored=true;
  }
 }
})().catch(e=>{report.pass=false;report.error=e.stack;console.error(e);process.exitCode=1;}).finally(async()=>{
 fs.writeFileSync(__dirname+'/verification-v0.2.6.json',JSON.stringify(report,null,2));
 if(m)await m.disconnect();
});
