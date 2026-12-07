const fs=require('fs'),path=require('path'),crypto=require('crypto');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const root=path.resolve(__dirname,'..'),out=n=>path.join(__dirname,'r15-'+n),write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2)),wait=ms=>new Promise(r=>setTimeout(r,ms));
function hashes(d=path.join(root,'miniprogram')){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?hashes(path.join(d,e.name)):[[path.relative(root,path.join(d,e.name)),crypto.createHash('sha256').update(fs.readFileSync(path.join(d,e.name))).digest('hex')]])}
async function until(m,fn,label,ms=30000){const start=Date.now();while(Date.now()-start<ms){const v=await m.evaluate(fn);if(v)return v;await wait(100)}throw Error('Timeout: '+label)}
async function shot(m,name){const r=await m.evaluate(()=>{const p=getCurrentPages().pop();p.contactShadows?.update();p.webglRenderer.render(p.scene,p.camera);return {png:p.canvas.toDataURL('image/png'),drawCalls:p.webglRenderer.info.render.calls,yaw:p.yaw,phase:p.data.phase}});fs.writeFileSync(out(name+'.png'),Buffer.from(r.png.split(',')[1],'base64'));delete r.png;return {...r,file:'build/r15-'+name+'.png'}}
(async()=>{
 const initial=hashes(),report={startedAt:new Date().toISOString(),checks:[],flows:[],exceptions:[],method:'Production WXML buttons, production touch handlers and actual wall raycasts. In-memory owned-art fixture (no purchases); continuous drag uses real render-loop edge pan. Initial viewing direction is set to each source frame for repeatable evidence.'};
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let backup;
 const check=(name,pass,data)=>{report.checks.push({name,pass:!!pass,data});if(!pass)throw Error(name)};
 try{
  m.on('exception',e=>report.exceptions.push(e));backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write('storage-before.json',backup);report.device=await m.systemInfo();
  await m.evaluate(()=>{const app=getApp(),save=app.globalData.save,keys=['wallArt','catCloseArt','catLoungeArt'];app.globalData.save={...save,owned:[...new Set([...(save.owned||[]),...keys])],envOn:{...save.envOn,wallArt:true,catCloseArt:true,catLoungeArt:true},artPositions:{...save.artPositions,wallArt:{x:.45,y:1.35}}};wx.setStorageSync('cake_studio_save_v1',JSON.stringify(app.globalData.save))});
  await m.reLaunch('/pages/kitchen/kitchen');let page=await m.currentPage();
  await until(m,()=>{const p=getCurrentPages().pop();return p.data.ready&&p.decorTextures?.catLoungeArt&&p.decorGroup.getObjectByName('wallArt')},'art scene ready');
  const legacy=await m.evaluate(()=>{const p=getCurrentPages().pop(),f=p.decorGroup.getObjectByName('wallArt');return {position:f.position.toArray(),record:getApp().globalData.save.artPositions.wallArt}});
  check('旧记录缺 wallId 保留原后墙位置',Math.abs(legacy.position[0]-.45*1.18)<1e-8&&legacy.position[2]===-1.474&&!legacy.record.wallId,legacy);
  await (await page.$('.hud-decor')).tap();await wait(800);await until(m,()=>{const p=getCurrentPages().pop();return p.data.decorPanelOpen&&!p.cameraMove&&p.width>0},'decor panel');
  const original=await m.evaluate(()=>{const p=getCurrentPages().pop();return {position:p.camera.position.toArray(),quaternion:p.camera.quaternion.toArray(),fov:p.camera.fov}});
  await (await page.$('.decor-middle')).tap();await until(m,()=>getCurrentPages().pop().data.decorMiddleView,'middle view button');const middle=await m.evaluate(()=>{const p=getCurrentPages().pop();return {position:p.camera.position.toArray(),fov:p.camera.fov,active:p.data.decorMiddleView}});
  check('中间视角按钮切到房间中间且不改 FOV',middle.active&&JSON.stringify(middle.position)===JSON.stringify([0,1.45,.8])&&middle.fov===original.fov,middle);
  report.middleShot=await shot(m,'middle-view');await m.screenshot({path:out('middle-ui.png')});
  await (await page.$('.decor-middle')).tap();await until(m,()=>!getCurrentPages().pop().data.decorMiddleView,'return view button');const returned=await m.evaluate(()=>{const p=getCurrentPages().pop();return {position:p.camera.position.toArray(),quaternion:p.camera.quaternion.toArray(),active:p.data.decorMiddleView}});
  check('再点返回原视角',!returned.active&&JSON.stringify(returned.position)===JSON.stringify(original.position)&&returned.quaternion.every((x,i)=>Math.abs(x-original.quaternion[i])<1e-8),returned);
  await (await page.$('.decor-middle')).tap();await until(m,()=>getCurrentPages().pop().data.decorMiddleView,'middle view again');
  await m.evaluate(()=>{const p=getCurrentPages().pop();getApp().globalData.save.artPositions={...getApp().globalData.save.artPositions,wallArt:{x:1.45,y:1.8,wallId:'left'},catCloseArt:{x:1.3,y:2.2,wallId:'right'},catLoungeArt:{x:-1.3,y:1.8,wallId:'front'}};p.refreshDecor()});
  const flows=[{key:'wallArt',from:'left',to:'right',target:[2.574,2.2,-.498]},{key:'catCloseArt',from:'right',to:'front',target:[.708,2.2,3.074]},{key:'catLoungeArt',from:'front',to:'left',target:[-2.574,1.6,-.911]}];
  for(let i=0;i<flows.length;i++){
   const flow={...flows[i],frames:[]};
   const start=await m.evaluate(key=>{const p=getCurrentPages().pop(),frame=p.decorGroup.getObjectByName(key);p.cameraMove=null;p.camera.lookAt(frame.position);p.yaw=p.camera.rotation.y;p.pitch=p.camera.rotation.x;p.camera.updateMatrixWorld(true);p.scene.updateMatrixWorld(true);const v=frame.position.clone().project(p.camera),x=(v.x*.5+.5)*p.width,y=(-v.y*.5+.5)*p.height,at={clientX:p.canvasRect.left+x,clientY:p.canvasRect.top+y},stored=JSON.stringify(getApp().globalData.save.artPositions);p.onTouchStart({touches:[at]});return {gesture:p.gesture?.kind,selected:p.data.decorPlacementKey,stored,position:frame.position.toArray()}},flow.key);
   check(flow.from+'→'+flow.to+' 从画框直接开始拖动',start.gesture==='decorPlace'&&start.selected===flow.key,start);
   flow.frames.push(await shot(m,'flow-'+i+'-start'));
   const edge=await m.evaluate(target=>{const p=getCurrentPages().pop(),dx=target[0]-p.camera.position.x,dz=target[2]-p.camera.position.z,desired=Math.atan2(-dx,-dz);const delta=((desired-p.yaw+Math.PI*3)%(Math.PI*2))-Math.PI;const x=delta>0?2:p.width-2,y=p.height*.36;p.onTouchMove({touches:[{clientX:p.canvasRect.left+x,clientY:p.canvasRect.top+y}]});return {desired,edgeX:x,initialYaw:p.yaw}},flow.target);
   const panStart=Date.now();let stage=0;while(Date.now()-panStart<45000){
    const state=await m.evaluate(({desired,stored})=>{const p=getCurrentPages().pop(),delta=((desired-p.yaw+Math.PI*3)%(Math.PI*2))-Math.PI;return {delta,yaw:p.yaw,unchanged:JSON.stringify(getApp().globalData.save.artPositions)===stored,candidate:p.decorDragPoint}}, {desired:edge.desired,stored:start.stored});
    if(!state.unchanged)throw Error('Drag wrote storage before release');
    if(Math.abs(state.delta)<.18)break;
    if(stage<3&&Date.now()-panStart>stage*1800+700){flow.frames.push(await shot(m,'flow-'+i+'-pan-'+stage));stage++}
    await wait(120);
   }
   const moved=await m.evaluate(target=>{const p=getCurrentPages().pop(),v=p.bag.position.clone().fromArray(target).project(p.camera),x=(v.x*.5+.5)*p.width,y=(-v.y*.5+.5)*p.height;p.onTouchMove({touches:[{clientX:p.canvasRect.left+x,clientY:p.canvasRect.top+y}]});const frame=p.decorGroup.getObjectByName(p.data.decorPlacementKey);frame.updateMatrixWorld(true);const center=frame.localToWorld(p.bag.position.clone().set(0,0,.017)).project(p.camera),screen={x:(center.x*.5+.5)*p.width,y:(-center.y*.5+.5)*p.height};return {candidate:p.decorDragPoint,pointer:{x,y},screen,error:Math.hypot(screen.x-x,screen.y-y),gesture:p.gesture.kind}},flow.target);
   check(flow.from+'→'+flow.to+' 落点为画心且吸附目标墙',moved.candidate?.wallId===flow.to&&moved.error<1,moved);
   flow.frames.push(await shot(m,'flow-'+i+'-preview'));
   await m.evaluate(()=>getCurrentPages().pop().onTouchEnd({type:'touchend'}));
   const saved=await m.evaluate(key=>({point:getApp().globalData.save.artPositions[key],stored:JSON.parse(wx.getStorageSync('cake_studio_save_v1')).artPositions[key]}),flow.key);
   check(flow.from+'→'+flow.to+' 松手保存且内存与存档一致',saved.point.wallId===flow.to&&JSON.stringify(saved.point)===JSON.stringify(saved.stored),saved);
   flow.saved=saved;flow.pointerError=moved.error;flow.panElapsedMs=Date.now()-panStart;flow.frames.push(await shot(m,'flow-'+i+'-saved'));report.flows.push(flow);write('live.json',report);console.log(JSON.stringify({flow:i,from:flow.from,to:flow.to,pointerError:moved.error,saved:saved.point,panMs:flow.panElapsedMs}));
  }
  const cancelled=await m.evaluate(()=>{const p=getCurrentPages().pop(),key='catLoungeArt',frame=p.decorGroup.getObjectByName(key),before={storage:wx.getStorageSync('cake_studio_save_v1'),position:frame.position.toArray()};p.camera.lookAt(frame.position);p.yaw=p.camera.rotation.y;p.pitch=p.camera.rotation.x;p.camera.updateMatrixWorld();const v=frame.position.clone().project(p.camera),at={clientX:p.canvasRect.left+(v.x*.5+.5)*p.width,clientY:p.canvasRect.top+(-v.y*.5+.5)*p.height};p.onTouchStart({touches:[at]});p.onTouchMove({touches:[{clientX:at.clientX+25,clientY:at.clientY-15}]});p.onTouchEnd({type:'touchcancel'});return {unchanged:before.storage===wx.getStorageSync('cake_studio_save_v1'),poseRestored:frame.position.toArray().every((v,i)=>Math.abs(v-before.position[i])<1e-8)}});
  check('取消拖拽不保存并还原画框',cancelled.unchanged&&cancelled.poseRestored,cancelled);
  const savedPositions=await m.evaluate(()=>JSON.parse(JSON.stringify(getApp().globalData.save.artPositions)));
  await m.reLaunch('/pages/kitchen/kitchen');page=await m.currentPage();await until(m,()=>{const p=getCurrentPages().pop();return p.data.ready&&p.decorTextures?.catLoungeArt&&p.decorGroup.getObjectByName('catLoungeArt')},'reload saved art');
  const reload=await m.evaluate(()=>{const p=getCurrentPages().pop();return ['wallArt','catCloseArt','catLoungeArt'].map(key=>({key,wall:p.decorGroup.getObjectByName(key).userData.wallId,position:p.decorGroup.getObjectByName(key).position.toArray()}))});
  check('退出重进保留三个跨墙位置',reload.every(r=>r.wall===savedPositions[r.key].wallId),reload);report.defaultShot=await shot(m,'default-final');
  check('默认视角绘制调用不超过100',report.defaultShot.drawCalls<=100,report.defaultShot.drawCalls);
 }catch(e){report.error={message:e.message,stack:e.stack};try{report.failureState=await m.evaluate(()=>{const p=getCurrentPages().pop();return {phase:p.data.phase,ready:p.data.ready,error:p.data.error,hasTextures:!!p.decorTextures,hasFrame:!!p.decorGroup?.getObjectByName('wallArt'),frameKeys:p.decorGroup?.children.map(o=>o.name),fixtureOwned:getApp().globalData.save.owned.filter(k=>/Art$/.test(k))}})}catch{}console.error(e.stack);process.exitCode=1}
 finally{if(backup)try{report.storageRestore=await restoreVerificationStorage(m,backup)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}report.sourceIntegrity={unchanged:JSON.stringify(initial)===JSON.stringify(hashes()),files:initial.length};report.finishedAt=new Date().toISOString();write('live.json',report);await m.disconnect();console.log(JSON.stringify({passed:report.checks.filter(c=>c.pass).length,total:report.checks.length,flows:report.flows.length,error:report.error,restore:report.storageRestore,integrity:report.sourceIntegrity}));}
})();
