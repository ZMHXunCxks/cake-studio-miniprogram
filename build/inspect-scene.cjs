const a = require('miniprogram-automator');
(async () => {
 const m = await a.connect({wsEndpoint:'ws://127.0.0.1:9420'});
 try {
  console.log(JSON.stringify(await m.evaluate(() => {
   const p=getCurrentPages().pop();
   const v=p.camera.position.clone();
   const g=p.wallArt && p.wallArt.geometry.parameters;
   if(g) v.set(p.wallArt.position.x,p.wallArt.position.y+g.height/2,p.wallArt.position.z).project(p.camera);
   return {ready:p.data.ready,status:p._wallTextureStatus,art:p.wallArt&&p.wallArt.position.toArray(),geometry:g,camera:p.camera.position.toArray(),rotation:p.camera.rotation.toArray(),basePitch:p.basePitch,pitch:p.pitch,artTopNDC:v.toArray()};
  }),null,2));
  await m.evaluate(()=>getCurrentPages().pop().onResetView());
  await new Promise(r=>setTimeout(r,600));
  await m.screenshot({path:__dirname+'/kitchen-reset-view.png'});
 } finally {await m.disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1});
