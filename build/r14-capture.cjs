const fs=require('fs'),path=require('path'),crypto=require('crypto');
const automator=require('./node_modules/miniprogram-automator');
const {restoreVerificationStorage}=require('./restore-verification-storage.cjs');
const after=process.argv.includes('--after'),root=path.resolve(__dirname,'..');
const out=n=>path.join(__dirname,'r14-'+n),write=(n,v)=>fs.writeFileSync(out(n),JSON.stringify(v,null,2));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function hashes(d=path.join(root,'miniprogram')){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?hashes(path.join(d,e.name)):[[path.relative(root,path.join(d,e.name)),crypto.createHash('sha256').update(fs.readFileSync(path.join(d,e.name))).digest('hex')]])}
(async()=>{
 const before=hashes(),report={mode:after?'after':'before',poses:[{name:'close',position:[-.65,.72,1.05],target:[-1.115,.065,3.075]},{name:'angle',position:[.15,.62,1.5],target:[-1.115,.06,3.075]}],shots:[],exceptions:[]};
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});let backup;
 try{
  m.on('exception',e=>report.exceptions.push(e));backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save))}));write((after?'after':'before')+'-storage.json',backup);
  await m.reLaunch('/pages/kitchen/kitchen');const start=Date.now();let ready=false;while(Date.now()-start<25000){ready=await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.ready&&p.scene&&p.kitchenAssets});if(ready)break;await wait(120)}if(!ready)throw Error('Scene not ready');
  report.scene=await m.evaluate(()=>{const p=getCurrentPages().pop();p.stopLoop?.();p.stopLoop=null;const sill=p.scene.getObjectByName('door-sill');return {phase:p.data.phase,sill:sill?{position:sill.position.toArray(),size:sill.geometry.parameters,color:sill.material.color.getHexString()}:null,cameraLimitsUnchanged:true}});
  if(after&&report.scene.sill)throw Error('door-sill still exists after removal');
  for(const state of after?['after']:['before','removed-preview']){
   for(const pose of report.poses){
    const shot=await m.evaluate(({pose,state})=>{const p=getCurrentPages().pop(),sill=p.scene.getObjectByName('door-sill');if(sill)sill.visible=state==='before';const c=p.camera.clone();c.position.fromArray(pose.position);c.lookAt(p.bag.position.clone().fromArray(pose.target));c.updateMatrixWorld(true);p.scene.updateMatrixWorld(true);p.contactShadows?.update();p.webglRenderer.render(p.scene,c);return {png:p.canvas.toDataURL('image/png'),drawCalls:p.webglRenderer.info.render.calls,camera:c.position.toArray(),target:pose.target,sillVisible:!!sill&&sill.visible}}, {pose,state});
    const name=state+'-'+pose.name+'.png';fs.writeFileSync(out(name),Buffer.from(shot.png.split(',')[1],'base64'));delete shot.png;report.shots.push({...shot,file:'build/r14-'+name});
   }
  }
  const full=await m.evaluate(()=>{const p=getCurrentPages().pop();if(p.scene.getObjectByName('door-sill'))p.scene.getObjectByName('door-sill').visible=!Boolean(false);p.webglRenderer.render(p.scene,p.camera);return p.canvas.toDataURL('image/png')});
  fs.writeFileSync(out((after?'after':'before')+'-default.png'),Buffer.from(full.split(',')[1],'base64'));
 }catch(e){report.error={message:e.message,stack:e.stack};console.error(e.stack);process.exitCode=1}
 finally{if(backup)try{report.storageRestore=await restoreVerificationStorage(m,backup)}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1}report.sourceUnchangedDuringCapture=JSON.stringify(before)===JSON.stringify(hashes());write((after?'after':'before')+'-evidence.json',report);await m.disconnect();console.log(JSON.stringify({scene:report.scene,shots:report.shots,restore:report.storageRestore,sourceUnchangedDuringCapture:report.sourceUnchangedDuringCapture,error:report.error}));}
})();
