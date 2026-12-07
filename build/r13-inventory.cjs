const fs=require('fs'),path=require('path');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const out=n=>path.join(__dirname,'r13-'+n),write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const after=process.argv.includes('--after');
(async()=>{
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let backup;
 const report={mode:after?'after':'before',exceptions:[],shots:[],poses:[
  {name:'back',position:[-1.85,.5,-.05],target:[-1.85,.045,-1.49]},
  {name:'left',position:[-1.05,.5,1.0],target:[-2.59,.045,.8]},
  {name:'right',position:[1.05,.5,1.0],target:[2.59,.045,.8]},
  {name:'front',position:[-.65,.72,1.05],target:[-1.115,.065,3.075]},
  {name:'corner-back-left',position:[-1.65,.42,-.45],target:[-2.59,.04,-1.49]},
  {name:'corner-front-left',position:[-1.5,.45,2.0],target:[-2.59,.04,3.09]}]};
 try{
  m.on('exception',e=>report.exceptions.push(e));backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write((after?'after':'before')+'-storage.json',backup);
  await m.reLaunch('/pages/kitchen/kitchen');const start=Date.now();let ready=false;
  while(Date.now()-start<25000){ready=await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.ready&&p.kitchenAssets&&p._wallTextureStatus==='ready'});if(ready)break;await wait(100)}if(!ready)throw Error('Scene/wall texture not ready');
  report.inventory=await m.evaluate(async()=>{
   const p=getCurrentPages().pop();p.stopLoop?.();p.stopLoop=null;p.scene.updateMatrixWorld(true);
   const canvas=await p.getCanvas('#tex-wall'),ctx=canvas.getContext('2d'),pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
   const cw=canvas.width/2,ch=canvas.height/2;
   const sample=(x,y)=>{const i=(Math.floor(y)*canvas.width+Math.floor(x))*4;return Array.from(pixels.slice(i,i+3))};
   const walls=p.walls.map((wall,i)=>{
    const ox=i%2*cw,oy=Math.floor(i/2)*ch,rows=[];
    const x0=i===3?60:80,x1=i===3?240:cw-80;
    for(let y=ch-40;y<ch;y++){const colors=[];for(let x=x0;x<x1;x+=8)colors.push(sample(ox+x,oy+y));const rgb=[0,1,2].map(k=>colors.map(c=>c[k]).sort((a,b)=>a-b)[Math.floor(colors.length/2)]);rows.push({y,rgb,luminance:.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]})}
    const baseline=rows.slice(0,8).reduce((s,r)=>s+r.luminance,0)/8,firstDark=rows.find(r=>r.y<ch-1&&r.luminance<baseline*.70);
    const pos=wall.geometry.attributes.position,uv=wall.geometry.attributes.uv;
    return {index:i,name:wall.name,direction:['back','left','right','front'][i],position:wall.position.toArray(),yaw:wall.rotation.y,span:i===1||i===2?4.6:5.2,wallHeight:2.85,material:wall.material.type,geometry:wall.geometry.type,vertices:pos.count,triangles:wall.geometry.index.count/3,wallTextureRegion:{x:ox,y:oy,width:cw,height:ch},skirtingBefore:['present','missing','present','present outside door opening'][i],source:'同一张 bakery-walls-v3.webp 的墙底绘画',worldThickness:0,color:{type:'多色木纹绘画，无单一纯色值',samples:rows.filter(r=>r.y>=ch-20)},estimatedDarkBand:firstDark?{topPixel:firstDark.y,bottomPixel:ch-1,heightPixels:ch-firstDark.y,heightWorld:(ch-firstDark.y)/ch*2.85}:null,rows};
   });
   const separate=[];p.scene.traverse(o=>{if(/skirt|skirting|baseboard/i.test(o.name||''))separate.push(o.name)});
   return {texture:{file:'miniprogram/pages/kitchen/images/bakery-walls-v3.webp',width:canvas.width,height:canvas.height},walls,separateSkirtingObjects:separate,doorSillPresent:!!p.scene.getObjectByName('door-sill'),reference:{wall:'back / shelves',thicknessWorld:0,construction:'贴图中的分层深棕木线；后续应直接复用基准像素，避免额外厚度和受光色差'},plannedChange:'仅补 left/window；后墙、右墙、门墙及门洞保持原样。'};
  });
  for(const pose of report.poses){
   const shot=await m.evaluate(pose=>{const p=getCurrentPages().pop(),c=p.camera.clone();c.position.fromArray(pose.position);c.lookAt(p.bag.position.clone().fromArray(pose.target));c.updateMatrixWorld(true);p.contactShadows?.update();p.webglRenderer.render(p.scene,c);return {png:p.canvas.toDataURL('image/png'),drawCalls:p.webglRenderer.info.render.calls}},pose);
   const name=(after?'after-':'before-')+pose.name+'.png';fs.writeFileSync(out(name),Buffer.from(shot.png.split(',')[1],'base64'));delete shot.png;report.shots.push({...shot,wall:pose.name,file:'build/r13-'+name,camera:pose.position,target:pose.target});
  }
  const defaultShot=await m.evaluate(()=>{const p=getCurrentPages().pop();p.webglRenderer.render(p.scene,p.camera);return {png:p.canvas.toDataURL('image/png'),drawCalls:p.webglRenderer.info.render.calls}});
  fs.writeFileSync(out((after?'after':'before')+'-default.png'),Buffer.from(defaultShot.png.split(',')[1],'base64'));report.defaultDrawCalls=defaultShot.drawCalls;
 }catch(e){report.error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1}
 finally{if(backup)try{report.storageRestore=await restoreVerificationStorage(m,backup)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}write(after?'after-evidence.json':'skirt-inventory.json',report);await m.disconnect();console.log(JSON.stringify({walls:report.inventory?.walls.map(w=>({name:w.name,state:w.skirtingBefore,band:w.estimatedDarkBand,vertices:w.vertices,triangles:w.triangles})),separate:report.inventory?.separateSkirtingObjects,restore:report.storageRestore,error:report.error}));}
})();
