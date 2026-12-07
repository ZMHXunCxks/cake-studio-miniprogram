// R11 supplement: visible cream/decor volumes and masked cream surfaces.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const root=path.resolve(__dirname,'..'),out=n=>path.join(__dirname,'r11-cream-'+n);
const write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function hashes(d=path.join(root,'miniprogram')){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?hashes(path.join(d,e.name)):[[path.relative(root,path.join(d,e.name)),crypto.createHash('sha256').update(fs.readFileSync(path.join(d,e.name))).digest('hex')]])}
async function until(m,fn,label){const start=Date.now();while(Date.now()-start<25000){if(await m.evaluate(fn))return;await wait(80)}throw Error('Timeout: '+label)}
(async()=>{
 const initial=hashes(),report={startedAt:new Date().toISOString(),trials:[],exceptions:[],scope:'R11 追加取证，不修改业务代码',method:'检测所有实际可见奶油/装饰网格；实体用双面三角形射线奇偶判断内部；单层奶油面沿法线测距并读取 alphaMap 过滤透明区域。另记录花嘴开口中心，与金属实体采样分开。'};
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let backup;
 try{
  m.on('exception',e=>report.exceptions.push(e));
  backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write('storage-before.json',backup);report.device=await m.systemInfo();
  await m.reLaunch('/pages/kitchen/kitchen');await until(m,()=>{const p=getCurrentPages().pop();return p.data.ready&&p.kitchenAssets},'scene ready');
  await m.evaluate(()=>{
   const p=getCurrentPages().pop(),r=p._r11Cream={frames:[],shots:{},trial:0,frameStart:Date.now()};
   const V=()=>p.bag.position.clone();p.outer.top.smooth.geometry.computeBoundingBox();const Box=p.outer.top.smooth.geometry.boundingBox.constructor;
   const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return !o.material|| (Array.isArray(o.material)?o.material.some(m=>m.visible&&m.opacity>0):o.material.visible&&o.material.opacity>0)};
   r.colliders=()=>{
    const entries=[],add=(mesh,kind,surface=false,side=false)=>{if(!mesh?.isMesh||!visible(mesh))return;mesh.geometry.computeBoundingBox();entries.push({mesh,kind,surface,side,box:mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)})};
    p.fillings.forEach((f,i)=>{add(f.ridge,'filling'+(i+1)+'-ridge',true);add(f.smooth,'filling'+(i+1)+'-smooth',true);add(f.seam,'filling'+(i+1)+'-seam',false,true);f.fruits.traverse(o=>add(o,'filling-fruit'))});
    for(const key of ['top','side']){add(p.outer[key].ridge,'outer-'+key+'-ridge',true,key==='side');add(p.outer[key].smooth,'outer-'+key+'-smooth',true,key==='side')}
    add(p.outer.lip,'outer-lip');p.decoGroup.children.forEach(item=>item.traverse(o=>add(o,item.userData.isRosette?'rosette':'surface-decoration')));
    return entries;
   };
   r.alpha=(hit,mesh,cache,counters)=>{
    const mat=Array.isArray(mesh.material)?mesh.material[hit.face.materialIndex]:mesh.material;
    if(!mat||!mat.visible||mat.opacity<=0)return false;
    if(!mat.alphaMap)return true;
    const mask=Object.values(p.asmMasks||{}).find(m=>m.tex===mat.alphaMap);if(!mask)return true;
    let pixels=cache[mat.alphaMap.uuid];if(!pixels)pixels=cache[mat.alphaMap.uuid]={data:mask.ctx.getImageData(0,0,mask.w,mask.h).data,w:mask.w,h:mask.h};
    const uv=hit.uv.clone();mat.alphaMap.updateMatrix();mat.alphaMap.transformUv(uv);
    const x=Math.max(0,Math.min(pixels.w-1,Math.floor(uv.x*pixels.w))),y=Math.max(0,Math.min(pixels.h-1,Math.floor(uv.y*pixels.h)));
    const a=pixels.data[(y*pixels.w+x)*4+1]/255*mat.opacity;counters.alphaSamples++;if(a<mat.alphaTest){counters.transparentRejected++;return false}return true;
   };
   r.inside=(world,entry)=>{
    if(!entry.box.containsPoint(world))return null;
    const mesh=entry.mesh,inv=mesh.matrixWorld.clone().invert(),local=world.clone().applyMatrix4(inv),direction=V().set(.983,.091,.159).normalize().transformDirection(inv),ray=new p.raycaster.ray.constructor(local,direction),a=V(),b=V(),c=V(),hit=V(),ts=[];
    const pos=mesh.geometry.attributes.position,idx=mesh.geometry.index,count=idx?idx.count:pos.count;
    for(let i=0;i<count;i+=3){const ids=[0,1,2].map(k=>idx?idx.getX(i+k):i+k);a.fromBufferAttribute(pos,ids[0]);b.fromBufferAttribute(pos,ids[1]);c.fromBufferAttribute(pos,ids[2]);if(ray.intersectTriangle(a,b,c,false,hit)){const t=hit.clone().sub(local).dot(direction);if(t>1e-7)ts.push({t,world:hit.clone().applyMatrix4(mesh.matrixWorld)})}}
    ts.sort((a,b)=>a.t-b.t);const unique=ts.filter((t,i)=>!i||Math.abs(t.t-ts[i-1].t)>1e-6);
    if(unique.length%2!==1)return null;
    return {depth:unique[0].world.distanceTo(world),exit:unique[0].world.toArray(),crossings:unique.length};
   };
   r.measure=(elapsed)=>{
    p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld(true);const colliders=r.colliders(),cache={},counters={alphaSamples:0,transparentRejected:0},contacts=[],ray=new p.raycaster.constructor(),v=V();
    const tip=p.bag.localToWorld(V().set(-.016,0,0)),points=[{point:tip,part:'tip-opening-center'}];
    p.bag.traverse(o=>{if(!o.isMesh||!visible(o))return;let nozzle=false;for(let n=o;n&&n!==p.bag;n=n.parent)if(n===p.nozzle)nozzle=true;const pos=o.geometry.attributes.position;
     for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);points.push({point:v.clone(),part:nozzle?'nozzle-metal':'bag-body',mesh:o.name,index:i})}
     if(nozzle){const idx=o.geometry.index,n=idx?idx.count:pos.count;for(let i=0;i<n;i+=3){const center=V().set(0,0,0);for(let j=0;j<3;j++){const at=idx?idx.getX(i+j):i+j;center.add(V().fromBufferAttribute(pos,at))}center.multiplyScalar(1/3).applyMatrix4(o.matrixWorld);points.push({point:center,part:'nozzle-metal-face',face:i/3})}}
    });
    for(const sample of points)for(const entry of colliders){
     const q=sample.point;if(q.x<entry.box.min.x-.00001||q.x>entry.box.max.x+.00001||q.z<entry.box.min.z-.00001||q.z>entry.box.max.z+.00001||q.y>entry.box.max.y+.00001)continue;
     let contact=null;
     if(entry.surface){
      let depth,hit;
      if(entry.side){if(q.y<entry.box.min.y||q.y>entry.box.max.y)continue;const center=p.cake.getWorldPosition(V()),normal=q.clone().sub(center);normal.y=0;normal.normalize();const origin=center.clone().addScaledVector(normal,.5);origin.y=q.y;ray.set(origin,normal.clone().negate());hit=ray.intersectObject(entry.mesh,false).find(h=>r.alpha(h,entry.mesh,cache,counters));if(hit)depth=Math.hypot(hit.point.x-center.x,hit.point.z-center.z)-Math.hypot(q.x-center.x,q.z-center.z)}
      else{if(q.y< p.cake.getWorldPosition(V()).y)continue;ray.set(V().set(q.x,entry.box.max.y+.05,q.z),V().set(0,-1,0));hit=ray.intersectObject(entry.mesh,false).find(h=>r.alpha(h,entry.mesh,cache,counters));if(hit)depth=hit.point.y-q.y}
      if(depth>.00001)contact={depth,exit:hit.point.toArray(),surface:true};
     }else contact=r.inside(q,entry);
     if(contact)contacts.push({part:sample.part,collider:entry.kind,colliderName:entry.mesh.name,depth:contact.depth,point:q.toArray(),exit:contact.exit,index:sample.index,face:sample.face});
    }
    contacts.sort((a,b)=>b.depth-a.depth);const inventory={};for(const c of colliders)inventory[c.kind]=(inventory[c.kind]||0)+1;
    const cameraDirection=tip.clone().sub(p.camera.position),distance=cameraDirection.length();ray.set(p.camera.position,cameraDirection.normalize());const occluders=[];
    for(const c of colliders)for(const hit of ray.intersectObject(c.mesh,false)){if(hit.distance<distance-.00001&&r.alpha(hit,c.mesh,cache,counters)){occluders.push({kind:c.kind,distanceBeforeTip:distance-hit.distance});break}}
    const row={trial:r.trial,phase:p.data.phase,elapsed,tip:tip.toArray(),inventory,counters,contacts:contacts.slice(0,16),contactCount:contacts.length,metalContactCount:contacts.filter(c=>c.part!=='tip-opening-center').length,openingCenterContacts:contacts.filter(c=>c.part==='tip-opening-center'),occluders,bagPosition:p.bag.position.toArray()};r.frames.push(row);
    if(contacts.length&&!r.shots[r.trial]){p.webglRenderer.render(p.scene,p.camera);r.shots[r.trial]={trial:r.trial,elapsed,png:p.canvas.toDataURL('image/png'),contacts:row.contacts}}
    return row;
   };
   const original=p.advanceRosette;p.advanceRosette=function(now){const start=this.pipeMotion.start;original.call(this,now);if(this.bag.visible)r.measure(now-start)};
   r.point=(x,z,side=false)=>{const mesh=side?p.outer.side.ridge:p.outer.top.smooth,world=V();if(side)world.set(.157*Math.sin(x),z,.157*Math.cos(x));else world.set(x,-z,0);mesh.localToWorld(world);const point=world.project(p.camera);return {x:(point.x*.5+.5)*p.width,y:(-point.y*.5+.5)*p.height}};
   r.touch=(x,z,side=false,tap=false)=>{const t=r.point(x,z,side),at={clientX:p.canvasRect.left+t.x,clientY:p.canvasRect.top+t.y};p.onTouchStart({touches:[at]});if(tap)p.onTouchEnd({type:'touchend'});return {point:t,started:tap?!!p.pipeMotion:!!p.creamStroke}};
  });
  for(const phase of ['coatPipe','pipe'])for(let i=0;i<3;i++){
   await m.evaluate(async phase=>{const p=getCurrentPages().pop();p.onRestart();p.finishPhaseTransition(true);p.checkpoint={phase,recipe:p.data.recipe,order:p.data.order,creamLayers:{fill1:'white',fill2:'white',coat:'white'},fruitLayers:[{},{}],coatCoverage:85};await p.restoreCheckpoint()},phase);
   await until(m,()=>{const p=getCurrentPages().pop();return p.cameraPhase===p.data.phase&&!p.cameraMove&&!p.data.transitionTitle},'phase camera settled');
   const trial={id:report.trials.length+1,phase,index:i+1,fixture:'stage restored by production restoreCheckpoint'};
   await m.evaluate(id=>{getCurrentPages().pop()._r11Cream.trial=id},trial.id);
   if(phase==='coatPipe'){
    trial.action=i===1?'侧面连续挤奶油':i===2?'顶面靠边挤奶油':'顶面中心挤奶油';
    trial.touch=await m.evaluate(i=>{const p=getCurrentPages().pop();return p._r11Cream.touch(i===1?0:i===2?.11:0,0,i===1)},i);
    if(!trial.touch.started)throw Error('coatPipe touch did not start');
    for(let k=0;k<6;k++){await wait(70);await m.evaluate(k=>{const p=getCurrentPages().pop();return p._r11Cream.measure(k*70)},k)}
    await m.evaluate(()=>getCurrentPages().pop().onTouchEnd({type:'touchend'}));await wait(300);
   }else{
    trial.action=i===0?'单朵奶油花':i===1?'已有奶油花旁连续挤花':'含表面糖偶的内存压力场景';
    if(i===1){await m.evaluate(()=>getCurrentPages().pop()._r11Cream.touch(.08,-.08,false,true));await until(m,()=>!getCurrentPages().pop().pipeMotion,'existing rosette completes')}
    if(i===2){
     trial.fixture='内存中使用游戏自身 figure 模型，放在独立远端；仅验证装饰检测，不代表正常步骤提前出现装饰';
     await m.evaluate(()=>{const p=getCurrentPages().pop(),item=p.createDecorationModel('figure');item.userData.isDecoration=true;item.userData.type='figure';item.userData.radius=.026;item.position.set(-.10,.145,-.06);p.decoGroup.add(item)});
    }
    trial.touch=await m.evaluate(i=>getCurrentPages().pop()._r11Cream.touch(i===1?.112:.11,i===1?-.08:0,false,true),i);
    if(!trial.touch.started)throw Error('pipe touch did not start');
    await until(m,()=>!getCurrentPages().pop().pipeMotion,'rosette completes');
   }
   const capture=await m.evaluate(()=>{const p=getCurrentPages().pop();p.webglRenderer.render(p.scene,p.camera);return {frames:p._r11Cream.frames.filter(f=>f.trial===p._r11Cream.trial),png:p.canvas.toDataURL('image/png')}});
   trial.frames=capture.frames;const name='trial-'+trial.id+'.png';fs.writeFileSync(out(name),Buffer.from(capture.png.split(',')[1],'base64'));trial.image='build/r11-cream-'+name;
   report.trials.push(trial);write('evidence.json',report);console.log(JSON.stringify({trial:trial.id,phase,frames:trial.frames.length,contactFrames:trial.frames.filter(f=>f.contactCount).length,metalContactFrames:trial.frames.filter(f=>f.metalContactCount).length}));
  }
  const extra=await m.evaluate(()=>({shots:Object.values(getCurrentPages().pop()._r11Cream.shots),frames:getCurrentPages().pop()._r11Cream.frames}));
  report.frames=extra.frames;report.contactScreenshots=[];for(const shot of extra.shots){const name='contact-'+shot.trial+'.png';fs.writeFileSync(out(name),Buffer.from(shot.png.split(',')[1],'base64'));delete shot.png;report.contactScreenshots.push({...shot,path:'build/r11-cream-'+name})}
  report.summary={coatTrials:report.trials.filter(t=>t.phase==='coatPipe').length,pipeTrials:report.trials.filter(t=>t.phase==='pipe').length,frames:extra.frames.length,contactFrames:extra.frames.filter(f=>f.contactCount).length,metalContactFrames:extra.frames.filter(f=>f.metalContactCount).length,openingContactFrames:extra.frames.filter(f=>f.openingCenterContacts.length).length,maxDepthMm:Math.max(0,...extra.frames.flatMap(f=>f.contacts.map(c=>c.depth)))*1000};
 }catch(e){report.error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1}
 finally{if(backup)try{report.storageRestore=await restoreVerificationStorage(m,backup)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}report.sourceIntegrity={unchanged:JSON.stringify(initial)===JSON.stringify(hashes()),files:initial.length};report.finishedAt=new Date().toISOString();write('evidence.json',report);await m.disconnect();console.log(JSON.stringify({summary:report.summary,error:report.error,restore:report.storageRestore,integrity:report.sourceIntegrity}));}
})();
