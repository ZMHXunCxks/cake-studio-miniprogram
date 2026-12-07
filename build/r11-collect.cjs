// R11 diagnosis only: real runtime meshes, real touch/raycast, real animation clock.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const extended=process.argv.includes('--extended');
const assemblyOnly=process.argv.includes('--assembly-only');
const root=path.resolve(__dirname,'..'),out=n=>path.join(__dirname,(assemblyOnly?'r11-assembly-':extended?'r11-extended-':'r11-')+n);
const write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function hashes(dir=path.join(root,'miniprogram')){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?hashes(path.join(dir,e.name)):[[path.relative(root,path.join(dir,e.name)),crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,e.name))).digest('hex')]])}
async function until(m,fn,label,ms=20000){const start=Date.now();while(Date.now()-start<ms){if(await m.evaluate(fn))return;await wait(80)}throw Error('Timeout: '+label)}
(async()=>{
 const beforeHashes=hashes(),report={startedAt:new Date().toISOString(),method:'Restore existing pipe checkpoint, use production touch handlers/raycast to place one rosette per trial; sample every original advanceRosette frame without clock acceleration. AABB overlap plus actual bag mesh vertex penetration below raycast cream surface; no production source edits.',trials:[],exceptions:[]};
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let snapshot;
 try{
  m.on('exception',e=>report.exceptions.push(e));report.device=await m.systemInfo();
  snapshot=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write('storage-before.json',snapshot);
  await m.reLaunch('/pages/kitchen/kitchen');
  await until(m,()=>{const p=getCurrentPages().pop();return p.data.ready&&p.bag&&p.kitchenAssets},'scene ready');
  await m.evaluate(async()=>{const p=getCurrentPages().pop();p.onRestart();p.finishPhaseTransition(true);p.checkpoint={phase:'pipe',recipe:p.data.recipe,order:p.data.order,creamLayers:{fill1:'white',fill2:'white',coat:'white'},fruitLayers:[{},{}],coatCoverage:85};await p.restoreCheckpoint()});
  await until(m,()=>{const p=getCurrentPages().pop();return p.data.phase==='pipe'&&p.cameraPhase==='pipe'&&!p.cameraMove},'pipe camera settled');
  report.model=await m.evaluate(()=>{
   const p=getCurrentPages().pop(),r=p._r11={trial:0,frames:[],shots:{},peaks:{}};
   const V=()=>p.bag.position.clone(),Box=p.outer.top.smooth.geometry.boundingBox?.constructor;
   p.scene.updateMatrixWorld(true);p.outer.top.smooth.geometry.computeBoundingBox();
   const BoxType=p.outer.top.smooth.geometry.boundingBox.constructor;
   const vector=a=>V().set(...a),isNozzle=o=>{for(let n=o;n&&n!==p.bag;n=n.parent)if(n===p.nozzle)return true;return false};
   r.measure=(elapsed,phase='pipe')=>{
    p.scene.updateMatrixWorld(true);
    const top=phase==='fill1Pipe'?p.slices[0]:phase==='fill2Pipe'?p.slices[1]:p.outer.top.smooth;
    if(!top.geometry.boundingBox)top.geometry.computeBoundingBox();
    const topBox=top.geometry.boundingBox.clone().applyMatrix4(top.matrixWorld),cakeBox=phase.startsWith('fill')?topBox.clone():new BoxType().setFromObject(p.outer.side.smooth).union(topBox),bagBox=new BoxType().setFromObject(p.bag);
    const sideStroke=phase==='coatPipe'&&p.creamStroke&&Math.abs(p.creamStroke.normal.y)<.5;
    const sideBox=new BoxType().setFromObject(p.outer.side.smooth),cakeCenter=p.cake.getWorldPosition(V());
    const tableBox=new BoxType().makeEmpty();p.turntable.traverse(o=>{if(!o.isMesh)return;for(let n=o;n;n=n.parent)if(n===p.cake)return;tableBox.union(new BoxType().setFromObject(o))});
    const parts={nozzle:{vertices:0,insideVertices:0,maxDepth:0,minClearance:null,deepest:null},body:{vertices:0,insideVertices:0,maxDepth:0,minClearance:null,deepest:null}};
    const rosetteParts={nozzle:{insideVertices:0,maxDepth:0,deepest:null},body:{insideVertices:0,maxDepth:0,deepest:null}};
    const ray=new p.raycaster.constructor(),down=vector([0,-1,0]),origin=V(),v=V();
    let tipLocalX=Infinity,tipWorld=null;
    p.bag.traverse(o=>{
     if(!o.isMesh||!o.visible)return;const a=o.geometry.attributes.position,part=parts[isNozzle(o)?'nozzle':'body'];
     for(let i=0;i<a.count;i++){
      v.set(a.getX(i),a.getY(i),a.getZ(i)).applyMatrix4(o.matrixWorld);part.vertices++;
      if(isNozzle(o)){const local=p.bag.worldToLocal(v.clone());if(local.x<tipLocalX){tipLocalX=local.x;tipWorld=v.toArray()}}
      if(v.x<topBox.min.x||v.x>topBox.max.x||v.z<topBox.min.z||v.z>topBox.max.z)continue;
      if(v.y>topBox.max.y+.05||v.y<cakeBox.min.y)continue;
      origin.set(v.x,topBox.max.y+.15,v.z);ray.set(origin,down);
      if(p.pipeMotion?.rosette?.visible){const creamHit=ray.intersectObject(p.pipeMotion.rosette,false)[0];if(creamHit){const depth=creamHit.point.y-v.y,partCream=rosetteParts[isNozzle(o)?'nozzle':'body'];if(depth>.00001){partCream.insideVertices++;if(depth>partCream.maxDepth){partCream.maxDepth=depth;partCream.deepest={point:v.toArray(),surface:creamHit.point.toArray(),mesh:o.name,index:i}}}}}
      let hit,clearance;
      if(sideStroke){
       if(v.y<sideBox.min.y||v.y>sideBox.max.y)continue;
       const normal=v.clone().sub(cakeCenter);normal.y=0;normal.normalize();origin.copy(cakeCenter).addScaledVector(normal,.5);origin.y=v.y;ray.set(origin,normal.clone().negate());
       hit=ray.intersectObject(p.outer.side.smooth,false)[0];if(!hit)continue;
       clearance=Math.hypot(v.x-cakeCenter.x,v.z-cakeCenter.z)-Math.hypot(hit.point.x-cakeCenter.x,hit.point.z-cakeCenter.z);
      }else{hit=ray.intersectObject(top,false)[0];if(!hit)continue;clearance=v.y-hit.point.y}
      if(part.minClearance===null||clearance<part.minClearance)part.minClearance=clearance;
      if(clearance<-.00001){part.insideVertices++;if(-clearance>part.maxDepth){part.maxDepth=-clearance;part.deepest={point:v.toArray(),surface:hit.point.toArray(),mesh:o.name,index:i}}}
     }
    });
    const overlap=bagBox.clone().intersect(cakeBox),size=overlap.isEmpty()?vector([0,0,0]):overlap.getSize(V());
    const row={trial:r.trial,phase,elapsed,depthAxis:sideStroke?'horizontal outward normal':'vertical',visibleSurfaceOnly:true,bagVisible:p.bag.visible,bagPosition:p.bag.position.toArray(),bagQuaternion:p.bag.quaternion.toArray(),parts,rosetteParts,tip:{localX:tipLocalX,world:tipWorld},cakeBounds:{min:cakeBox.min.toArray(),max:cakeBox.max.toArray()},topBounds:{min:topBox.min.toArray(),max:topBox.max.toArray()},bagBounds:{min:bagBox.min.toArray(),max:bagBox.max.toArray()},aabbOverlap:bagBox.intersectsBox(cakeBox),aabbOverlapSize:size.toArray(),turntableAabbOverlap:!tableBox.isEmpty()&&bagBox.intersectsBox(tableBox)};
    r.frames.push(row);return row;
   };
   const original=p.advanceRosette;
   p.advanceRosette=function(now){const motion=this.pipeMotion,elapsed=now-motion.start;original.call(this,now);if(!this.bag.visible)return;const row=r.measure(elapsed);const stage=elapsed<180?'approach':elapsed<750?'squeeze':'lift',key=r.trial+'-'+stage;const depth=Math.max(row.parts.nozzle.maxDepth,row.parts.body.maxDepth);let capture=!r.shots[key];
    if(depth>(r.peaks[r.trial]?.depth||0)){r.peaks[r.trial]={depth,elapsed};capture=true}
    if(capture){this.webglRenderer.render(this.scene,this.camera);r.shots[key]={trial:r.trial,stage,elapsed,depth,png:this.canvas.toDataURL('image/png')}}
   };
   const meshes=[];p.bag.traverse(o=>{if(!o.isMesh)return;o.geometry.computeBoundingBox();meshes.push({name:o.name,nozzle:isNozzle(o),vertices:o.geometry.attributes.position.count,localBounds:{min:o.geometry.boundingBox.min.toArray(),max:o.geometry.boundingBox.max.toArray()},position:o.position.toArray(),rotation:o.rotation.toArray(),scale:o.scale.toArray()})});
   return {asset:p.bag.userData.assetModel,meshes,sceneUnits:'1 scene unit = 1 m; depths also reported in mm',phase:p.data.phase};
  });
  for(let i=0;i<(assemblyOnly?0:8);i++){
   const angle=i*Math.PI/4,x=.115*Math.cos(angle),z=.115*Math.sin(angle);
   const start=Date.now();const touch=await m.evaluate(({id,x,z})=>{
    const p=getCurrentPages().pop();p._r11.trial=id;p.resetRosetteMotion(false);
    for(const child of p.decoGroup.children.slice()){p.decoGroup.remove(child);child.traverse(o=>{o.geometry?.dispose();if(o.material?.dispose)o.material.dispose()})}
    p.setData({rosetteCount:0,pipeBusy:false});p.wishBearing=null;
    const v=p.bag.position.clone().set(x,.15,z);p.cake.localToWorld(v);v.project(p.camera);
    const sx=(v.x*.5+.5)*p.width,sy=(-v.y*.5+.5)*p.height;
    const hit=p.finishingHit({x:sx,y:sy});if(!hit)throw Error('No production raycast hit');
    const at={clientX:p.canvasRect.left+sx,clientY:p.canvasRect.top+sy};p.onTouchStart({touches:[at]});p.onTouchEnd({type:'touchend'});
    return {requested:{x,z},screen:{x:sx,y:sy},hit:hit.point.toArray(),started:!!p.pipeMotion,local:hit.point.clone().applyMatrix4(p.cake.matrixWorld.clone().invert()).toArray()};
   },{id:i+1,x,z});
   if(!touch.started)throw Error('Production placement rejected trial '+(i+1));
   await until(m,()=>{const p=getCurrentPages().pop();return !p.pipeMotion&&!p.pipeQueue.length},'rosette completes',12000);
   report.trials.push({id:i+1,touch,elapsedMs:Date.now()-start});console.log(JSON.stringify(report.trials.at(-1)));
  }
  if(extended||assemblyOnly){
   report.assemblyTrials=[];
   for(const phase of ['fill1Pipe','fill2Pipe','coatPipe']){
    await m.evaluate(async phase=>{const p=getCurrentPages().pop();p.onRestart();p.finishPhaseTransition(true);p.checkpoint={phase,recipe:p.data.recipe,order:p.data.order,creamLayers:{fill1:'white',fill2:'white'},fruitLayers:[{},{}]};await p.restoreCheckpoint()},phase);
    await until(m,()=>{const p=getCurrentPages().pop();return p.cameraPhase===p.data.phase&&!p.cameraMove},'assembly camera settled');
    const points=[[0,0],[.11,0],[-.11,0],[0,.11],[0,-.11]];
    if(phase==='coatPipe')for(const angle of [-.6,0,.6])points.push([.157*Math.sin(angle),.157*Math.cos(angle),'side']);
    for(let j=0;j<points.length;j++){
     const id=report.assemblyTrials.length+9;
     const result=await m.evaluate(({id,point})=>{
      const p=getCurrentPages().pop();p._r11.trial=id;const side=point[2]==='side',mesh=p.currentTargets().find(t=>t.kind===(side?'side':'disc')).ridge;
      const v=p.bag.position.clone();if(side)v.set(point[0],0,point[1]);else v.set(point[0],point[1],0);mesh.localToWorld(v);v.project(p.camera);
      const x=(v.x*.5+.5)*p.width,y=(-v.y*.5+.5)*p.height,hit=p.assemblyHit({x,y});if(!hit)throw Error('Assembly raycast missed');
      p.onTouchStart({touches:[{clientX:p.canvasRect.left+x,clientY:p.canvasRect.top+y}]});return {phase:p.data.phase,kind:hit.target.kind,hit:hit.hit.point.toArray(),started:!!p.creamStroke};
     },{id,point:points[j]});
     if(!result.started)throw Error('Assembly stroke did not start');
     for(let k=0;k<4;k++){await wait(100);await m.evaluate(k=>{const p=getCurrentPages().pop();return p._r11.measure(k*100,p.data.phase)},k)}
     const canvas=await m.evaluate(()=>{const p=getCurrentPages().pop();p.webglRenderer.render(p.scene,p.camera);return p.canvas.toDataURL('image/png')});
     const filename='assembly-'+phase+'-'+j+'.png';fs.writeFileSync(out(filename),Buffer.from(canvas.split(',')[1],'base64'));
     await m.evaluate(()=>getCurrentPages().pop().onTouchEnd({type:'touchend'}));await wait(350);
     report.assemblyTrials.push({id,...result,image:'build/'+(assemblyOnly?'r11-assembly-':'r11-extended-')+filename});
    }
   }
  }
  const evidence=await m.evaluate(()=>({frames:getCurrentPages().pop()._r11.frames,shots:Object.values(getCurrentPages().pop()._r11.shots)}));
  report.frames=evidence.frames;report.screenshots=[];
  for(const s of evidence.shots){const name='pipe-'+s.trial+'-'+s.stage+'.png';fs.writeFileSync(out(name),Buffer.from(s.png.split(',')[1],'base64'));delete s.png;report.screenshots.push({...s,path:'build/'+(extended?'r11-extended-':'r11-')+name})}
  report.summary={trials:report.trials.length,assemblyTrials:report.assemblyTrials?.length||0,frames:report.frames.length,overlapFrames:report.frames.filter(f=>f.aabbOverlap).length,nozzlePenetrationFrames:report.frames.filter(f=>f.parts.nozzle.insideVertices).length,bodyPenetrationFrames:report.frames.filter(f=>f.parts.body.insideVertices).length,maxNozzleDepthMm:Math.max(0,...report.frames.map(f=>f.parts.nozzle.maxDepth))*1000,maxBodyDepthMm:Math.max(0,...report.frames.map(f=>f.parts.body.maxDepth))*1000,maxRosetteNozzleDepthMm:Math.max(0,...report.frames.map(f=>f.rosetteParts.nozzle.maxDepth))*1000,maxRosetteBodyDepthMm:Math.max(0,...report.frames.map(f=>f.rosetteParts.body.maxDepth))*1000,turntableOverlapFrames:report.frames.filter(f=>f.turntableAabbOverlap).length};
 }catch(e){report.error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1}
 finally{
  if(snapshot)try{report.storageRestore=await restoreVerificationStorage(m,snapshot)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}
  report.sourceIntegrity={unchanged:JSON.stringify(beforeHashes)===JSON.stringify(hashes()),files:beforeHashes.length};report.finishedAt=new Date().toISOString();write('clip-evidence.json',report);await m.disconnect();console.log(JSON.stringify({summary:report.summary,error:report.error,restore:report.storageRestore,integrity:report.sourceIntegrity}));
 }
})();
