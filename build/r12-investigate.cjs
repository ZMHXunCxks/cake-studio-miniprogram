// Read-only production source. All comparison changes are temporary runtime state.
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const Jimp=require('./node_modules/jimp');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const isolate=process.argv.includes('--isolate');
const afterCapture=process.argv.includes('--after');
const root=path.resolve(__dirname,'..'),prefix=afterCapture?'r12-after-':isolate?'r12-isolate-':'r12-',out=n=>path.join(__dirname,prefix+n);
const write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function hashes(d=path.join(root,'miniprogram')){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?hashes(path.join(d,e.name)):[[path.relative(root,path.join(d,e.name)),crypto.createHash('sha256').update(fs.readFileSync(path.join(d,e.name))).digest('hex')]])}
(async()=>{
 const initial=hashes(),report={status:'R12 取证中，未修复',startedAt:new Date().toISOString(),exceptions:[],shots:[],poses:[{name:'overview',position:[-.45,1.6,.65],target:[-2.25,1.55,-1.4]},{name:'detail',position:[-1.55,1.7,-.35],target:[-2.6,1.7,-1.5]}]};
 if(afterCapture){report.status='R12 修复后截图';report.poses.push({name:'default'})}
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let backup;
 try{
  m.on('exception',e=>report.exceptions.push(e));backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write('storage-before.json',backup);
  report.device=await m.systemInfo();await m.reLaunch('/pages/kitchen/kitchen');
  const start=Date.now();let ready=false;while(Date.now()-start<25000){ready=await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.ready&&p.kitchenAssets&&p._wallTextureStatus==='ready'});if(ready)break;await wait(100)}if(!ready)throw Error('Scene/atlas not ready');
  report.inventory=await m.evaluate(async()=>{
   const p=getCurrentPages().pop();p.stopLoop?.();p.stopLoop=null;p.scene.updateMatrixWorld(true);
   const canvas=await p.getCanvas('#tex-wall'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
   const all=[];p.scene.traverse(o=>all.push(o));
   const shafts=all.filter(o=>o.isMesh&&o.material?.isShaderMaterial&&o.material.fragmentShader.includes('tail=')&&o.material.fragmentShader.includes('.018'));
   const planes=all.filter(o=>o.isMesh&&(/sun|wall-glow/.test(o.name)||shafts.includes(o)));
   const lights=all.filter(o=>o.isLight),materials=[...new Set(p.walls.map(w=>w.material))];
   p._r12={all,planes,shafts,lights,visibility:all.map(o=>[o,o.visible]),materials:materials.map(mat=>({mat,map:mat.map,color:mat.color.clone()})),environment:p.scene.environment,wallUV:p.walls.map(w=>({wall:w,array:w.geometry.attributes.uv.array.slice()})),pixels,width:canvas.width,height:canvas.height};
   const glow=p.scene.getObjectByName('wall-glow');const glowInfo=glow?{position:glow.position.toArray(),size:glow.geometry.parameters,material:{type:glow.material.type,blending:glow.material.blending,transparent:glow.material.transparent,depthWrite:glow.material.depthWrite},leftEdgeAlpha:[1.05,1.35,1.65,1.95,2.25].map(y=>{const img=glow.material.map.image,j=Math.round(y/glow.geometry.parameters.height*(img.height-1));return {worldY:y,row:j,alphaByte:img.data[j*img.width*4+3]}})}:null;
   return {walls:p.walls.map(w=>({name:w.name,uuid:w.uuid,position:w.position.toArray(),rotation:w.rotation.toArray(),geometry:w.geometry.type,vertices:w.geometry.attributes.position.count,triangles:w.geometry.index.count/3,material:{uuid:w.material.uuid,type:w.material.type,color:w.material.color.getHexString(),map:w.material.map.uuid,side:w.material.side,transparent:w.material.transparent,toneMapped:w.material.toneMapped,vertexColors:w.material.vertexColors,normalMap:!!w.material.normalMap,lightMap:!!w.material.lightMap}})),lightPlanes:planes.map(o=>({name:o.name||'(unnamed light shaft)',uuid:o.uuid,position:o.position.toArray(),size:o.geometry.parameters,material:o.material.type,geometry:o.geometry.type})),wallGlowPresent:!!glow,wallGlow:glowInfo,lights:lights.map(o=>({type:o.type,name:o.name,visible:o.visible,intensity:o.intensity})),atlas:{width:canvas.width,height:canvas.height,file:'miniprogram/pages/kitchen/images/bakery-walls-v3.webp'}};
  });
  const cases=afterCapture?['baseline']:isolate?['baseline','hide-wall-glow','wall-texture-off','wall-texture-off-no-glow']:['baseline','hide-sun-patch','hide-sun-on-floor','hide-sun-on-counter','hide-light-shafts','hide-all-light-planes','lights-off','environment-off','wall-texture-off','hide-window-wall','hide-shelves-wall','shift-back-uv'];
  for(const name of cases)for(const pose of report.poses){
   const result=await m.evaluate(({name,pose,isolate})=>{
    const p=getCurrentPages().pop(),r=p._r12;
    for(const [o,v]of r.visibility)o.visible=v;for(const saved of r.materials){saved.mat.map=saved.map;saved.mat.color.copy(saved.color);saved.mat.needsUpdate=true}p.scene.environment=r.environment;
    for(const s of r.wallUV){s.wall.geometry.attributes.uv.array.set(s.array);s.wall.geometry.attributes.uv.needsUpdate=true}
    let affected=[];
    const hide=objects=>{for(const o of objects){o.visible=false;affected.push(o.name||o.uuid)}};
    if(name==='hide-sun-patch')hide(r.planes.filter(o=>o.name==='sun-patch'));
    if(name==='hide-sun-on-floor')hide(r.planes.filter(o=>o.name==='sun-on-floor'));
    if(name==='hide-sun-on-counter')hide(r.planes.filter(o=>o.name==='sun-on-counter'));
    if(name==='hide-light-shafts')hide(r.shafts);
    if(name==='hide-all-light-planes')hide(r.planes);
    if(name==='hide-wall-glow'||name==='wall-texture-off-no-glow')hide(r.planes.filter(o=>o.name==='wall-glow'));
    if(name==='lights-off')hide(r.lights);
    if(name==='environment-off'){p.scene.environment=null;affected=['scene.environment']}
    if(name==='wall-texture-off'||name==='wall-texture-off-no-glow')for(const saved of r.materials){saved.mat.map=null;saved.mat.color.setHex(0xb77844);saved.mat.needsUpdate=true;affected.push('shared wall texture')}
    if(name==='hide-window-wall')hide([p.walls[1]]);
    if(name==='hide-shelves-wall')hide([p.walls[0]]);
    if(name==='shift-back-uv'){const uv=p.walls[0].geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setX(i,Math.min(.4995,uv.getX(i)+.025));uv.needsUpdate=true;affected=['shelves UV +0.025 diagnostic only']}
    const c=p.camera.clone();if(pose.name!=='default'){c.position.fromArray(pose.position);c.lookAt(p.bag.position.clone().fromArray(pose.target))}c.updateMatrixWorld(true);p.scene.updateMatrixWorld(true);
    const vector=()=>p.bag.position.clone(),ray=new p.raycaster.constructor(),points=[],visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true};
    for(const y of [1.05,1.35,1.65,1.95,2.25])for(const distance of (isolate?[.005,.02,.05,.12,.25,.395,.399,.401,.405,.42,.5,.8]:[.005,.02,.05,.12,.25,.5,.8]))for(const wallIndex of [0,1]){
     const world=vector().set(wallIndex===0?-2.6+distance:-2.6,y,wallIndex===0?-1.5:-1.5+distance);
     ray.set(c.position,world.clone().sub(c.position).normalize());
     const hits=ray.intersectObjects(p.scene.children,true).filter(h=>visible(h.object));
     const hit=hits.find(h=>h.object===p.walls[wallIndex]);const screen=world.clone().project(c);let sample=null;
     if(hit?.uv){const uv=hit.uv.clone();const texture=r.materials[0].map;texture.updateMatrix();texture.transformUv(uv);const tx=Math.min(r.width-1,Math.max(0,Math.floor(uv.x*r.width))),ty=Math.min(r.height-1,Math.max(0,Math.floor(uv.y*r.height))),i=(ty*r.width+tx)*4;sample={rawUV:hit.uv.toArray(),atlasPixel:[tx,ty],rgb:Array.from(r.pixels.slice(i,i+3)),normal:hit.face.normal.clone().transformDirection(hit.object.matrixWorld).toArray()}}
     points.push({wall:wallIndex===0?'shelves':'window',y,distance,world:world.toArray(),screen:{x:(screen.x*.5+.5)*p.canvas.width,y:(-screen.y*.5+.5)*p.canvas.height},firstHits:hits.slice(0,5).map(h=>({name:h.object.name||'(unnamed)',uuid:h.object.uuid,distance:h.distance,material:h.object.material?.type})),sample});
    }
    const glow=r.planes.find(o=>o.name==='wall-glow');const edgeScreens=glow?[1.05,1.35,1.65,1.95,2.25].map(y=>{const world=glow.localToWorld(vector().set(-glow.geometry.parameters.width/2,y-glow.geometry.parameters.height/2,0)),screen=world.clone().project(c);return {world:world.toArray(),screen:{x:(screen.x*.5+.5)*p.canvas.width,y:(-screen.y*.5+.5)*p.canvas.height}}}):[];
    p.contactShadows?.update();p.webglRenderer.render(p.scene,c);
    return {case:name,pose:pose.name,affected,png:p.canvas.toDataURL('image/png'),drawCalls:p.webglRenderer.info.render.calls,canvas:[p.canvas.width,p.canvas.height],points,edgeScreens};
   },{name,pose,isolate});
   const file=name+'-'+pose.name+'.png';fs.writeFileSync(out(file),Buffer.from(result.png.split(',')[1],'base64'));delete result.png;result.file='build/'+prefix+file;report.shots.push(result);
  }
  const images={};for(const s of report.shots)images[s.case+'-'+s.pose]=await Jimp.read(path.join(root,s.file));
  const pixel=(img,x,y)=>{x=Math.max(0,Math.min(img.bitmap.width-1,Math.round(x)));y=Math.max(0,Math.min(img.bitmap.height-1,Math.round(y)));const i=(y*img.bitmap.width+x)*4;return Array.from(img.bitmap.data.slice(i,i+3))};
  for(const s of report.shots){const image=images[s.case+'-'+s.pose];for(const p of s.points){p.renderedRGB=pixel(image,p.screen.x,p.screen.y);p.renderedLuminance=.2126*p.renderedRGB[0]+.7152*p.renderedRGB[1]+.0722*p.renderedRGB[2]}for(const e of s.edgeScreens)e.samples=[-3,-1,1,3].map(dx=>({dx,rgb:pixel(image,e.screen.x+dx,e.screen.y)}))}
  report.comparisons=report.shots.filter(s=>s.case!=='baseline').map(s=>{
   const base=images['baseline-'+s.pose],image=images[s.case+'-'+s.pose];let pixels=0,maxDelta=0,sum=0;const bounds=[image.bitmap.width,image.bitmap.height,-1,-1];
   for(let y=0;y<image.bitmap.height;y++)for(let x=0;x<image.bitmap.width;x++){const i=(y*image.bitmap.width+x)*4;let delta=0;for(let k=0;k<3;k++)delta=Math.max(delta,Math.abs(image.bitmap.data[i+k]-base.bitmap.data[i+k]));if(delta){pixels++;maxDelta=Math.max(maxDelta,delta);sum+=delta;bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y)}}
   const original=report.shots.find(b=>b.case==='baseline'&&b.pose===s.pose);const sampleDeltas=s.points.map((p,i)=>Math.max(...p.renderedRGB.map((v,k)=>Math.abs(v-original.points[i].renderedRGB[k]))));
   return {case:s.case,pose:s.pose,affected:s.affected,changedPixels:pixels,maxChannelDelta:maxDelta,meanChangedPixelDelta:pixels?sum/pixels:0,changedBounds:pixels?bounds:null,maxCornerSampleDelta:Math.max(...sampleDeltas)};
  });
 }catch(e){report.error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1}
 finally{
  try{await m.evaluate(()=>{const p=getCurrentPages().pop(),r=p?._r12;if(!r)return;for(const [o,v]of r.visibility)o.visible=v;for(const saved of r.materials){saved.mat.map=saved.map;saved.mat.color.copy(saved.color);saved.mat.needsUpdate=true}p.scene.environment=r.environment;for(const s of r.wallUV){s.wall.geometry.attributes.uv.array.set(s.array);s.wall.geometry.attributes.uv.needsUpdate=true}})}catch(e){report.runtimeRestoreError=e.message}
  if(backup)try{report.storageRestore=await restoreVerificationStorage(m,backup)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}
  report.sourceIntegrity={unchanged:JSON.stringify(initial)===JSON.stringify(hashes()),files:initial.length};report.finishedAt=new Date().toISOString();write('corner-raycast.json',report);await m.disconnect();console.log(JSON.stringify({wallGlow:report.inventory?.wallGlow,comparisons:report.comparisons,restore:report.storageRestore,integrity:report.sourceIntegrity,error:report.error}));
 }
})();
