const assert = require('node:assert/strict');
const THREE = require('../miniprogram/pages/kitchen/libs/three.js');
const {applyWallTexture, disposeWallTexture} = require('../miniprogram/pages/kitchen/core/wall-texture.js');
const {buildKitchen, COUNTER_TOP} = require('../miniprogram/pages/kitchen/core/scene-kitchen.js');
const storage = require('../miniprogram/core/storage.js');
global.Page = config => { global.pageConfig = config; };
require('../miniprogram/pages/kitchen/kitchen.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('PASS', name); }
function fakePage() {
 const scene = new THREE.Scene();
 const walls = require('../miniprogram/pages/kitchen/core/bakery-room.js').buildRoom(THREE,scene,.9,new THREE.MeshStandardMaterial());
 const camera = new THREE.PerspectiveCamera(58,390.4/346.65,.05,30);
 camera.position.set(0,1.42,.72); camera.lookAt(0,1,0);
 const images=[];
 const canvas={width:0,height:0,getContext:()=>({drawImage(){}}),createImage(){const img={width:1536,height:1024};images.push(img);return img;}};
 return {scene,walls,camera,images,getCanvas:async()=>canvas};
}
async function load(p,success=true) {
 const promise=applyWallTexture(p,'/images/test.jpg');
 await Promise.resolve();
 const img=p.images[p.images.length-1];
 if(success) img.onload(); else img.onerror();
 return promise;
}
(async()=>{
 const phases=['weigh','separate','yolkMix','whip','foldReady','fold','bake','baking','nozzlePlace','nozzleScrew','slice','fill1Pipe','fill1Spread','fill1Fruit','fill2Pipe','fill2Spread','fill2Fruit','coatPipe','coatSpread','pipe','deco','write','result'];
 let previous=-1;
 for(const phase of phases) check('工序状态 '+phase,()=>{
  const stages=pageConfig.buildStagesFor(phase);
  const current=phase==='result'?stages.length:stages.findIndex(s=>s.state==='current');
  assert.ok(current>=previous); previous=current;
  assert.ok(stages.slice(0,current).every(s=>s.state==='done'));
  assert.ok(stages.slice(current+1).every(s=>s.state==='locked'));
  if(phase==='result') assert.ok(stages.every(s=>s.state==='done'));
 });
 const p=fakePage();
 p.scene.updateMatrixWorld(true);
 for(const [i,dir] of [[0,[0,0,-1]],[1,[-1,0,0]],[2,[1,0,0]],[3,[0,0,1]]]){
  check('墙面完整且采用独立图集区域 '+i,()=>{
   const wall=p.walls[i], uv=wall.geometry.attributes.uv;
   const hit=new THREE.Raycaster(new THREE.Vector3(0,1.42,.72),new THREE.Vector3(...dir)).intersectObjects(p.walls);
   assert.equal(hit[0].object,wall);
   assert.equal(Math.floor(uv.getX(0)*2),i%2);
   assert.equal(Math.floor(uv.getY(0)*2),1-Math.floor(i/2));
  });
 }
 check('地板与天花封闭',()=>{for(const [y,name] of [[-1,'floor'],[1,'ceiling']]){
  const ray=new THREE.Raycaster(new THREE.Vector3(0,1.45,1.6),new THREE.Vector3(0,y,0));
  assert.ok(ray.intersectObject(p.scene.getObjectByName(name)).length);
 }});
 assert.equal(await load(p),true);
 check('四面墙共用已加载图集',()=>assert.ok(p.walls.every(w=>w.material.map===p._wallTexture)));
 const old=p._wallTexture;let oldTexDisposed=0;old.addEventListener('dispose',()=>oldTexDisposed++);
 assert.equal(await load(p),true);
 check('替换纹理释放旧资源',()=>assert.equal(oldTexDisposed,1));
 const kept=p._wallTexture;
 assert.equal(await load(p,false),false);
 check('加载失败保留已有图集',()=>assert.equal(p._wallTexture,kept));
 const stale=applyWallTexture(p,'/old.jpg');await Promise.resolve();const staleImage=p.images.at(-1);
 assert.equal(await load(p),true);staleImage.onerror();await stale;
 check('过期失败不覆盖新请求',()=>assert.equal(p._wallTextureStatus,'ready'));
 let disposed=0;p._wallTexture.addEventListener('dispose',()=>disposed++);
 const pending=applyWallTexture(p,'/pending.jpg');await Promise.resolve();const pendingImage=p.images.at(-1);
 p._disposed=true;disposeWallTexture(p);pendingImage.onload();assert.equal(await pending,false);
 check('销毁期间加载完成不复活场景',()=>{assert.ok(p.walls.every(w=>!w.material.map));assert.equal(p._wallTexture,null);assert.equal(p._wallTextureStatus,'disposed');assert.equal(disposed,1);assert.equal(p.scene.children.length,1);});
 const fail=fakePage();assert.equal(await load(fail,false),false);
 check('首次加载失败回退原墙',()=>{assert.ok(fail.walls.every(w=>!w.material.map));assert.equal(fail._wallTextureStatus,'fallback');});
 const early=fakePage();let resolveCanvas;early.getCanvas=()=>new Promise(r=>resolveCanvas=r);
 const waiting=applyWallTexture(early,'/early.jpg');early._disposed=true;disposeWallTexture(early);resolveCanvas({});
 assert.equal(await waiting,false);
 check('退出后不继续创建图像',()=>assert.equal(early.scene.children.length,1));
 const page=Object.create(pageConfig);page.data={pouring:false};page.setData=()=>{};
 let initialized=false;page.initGL=()=>{initialized=true;};page.onReady();page.dispose();
 await new Promise(r=>setTimeout(r,110));
 check('快速退出取消延迟3D初始化',()=>assert.equal(initialized,false));
 const kitchen=buildKitchen(THREE);
 const workPage=Object.assign(Object.create(pageConfig),kitchen);
 workPage.data={phase:'weigh'};
 workPage.camera.rotation.order='YXZ';
 workPage.camera.lookAt(kitchen.target);
 workPage.cameraHome=workPage.camera.position.clone();
 workPage.baseYaw=workPage.camera.rotation.y;
 workPage.basePitch=workPage.camera.rotation.x;
 for(const [width,height] of [[320,360],[390,324],[844,200]]) {
  check(width+'×'+height+'：连续上下转动时目标始终留在操作位',()=>{
   const camera=workPage.camera;
   camera.aspect=width/height;
   camera.updateProjectionMatrix();
   for(const phase of ['yolkMix','whip','fold','slice','fill1Pipe','fill2Fruit','coatSpread','pipe','write']) {
    workPage.data.phase=phase;
    workPage.frameWork(false);
    const reset=camera.position.clone();
    for(const [dx,dy] of [[1e4,1e4],[-1e4,-1e4],[0,NaN]]) {
     workPage.dragCamera(dx,dy);
     const ndc=workPage.workOrbit.view.target.clone().project(camera);
     assert.ok(Math.abs(ndc.x)<1e-8&&Math.abs(ndc.y)<1e-8,phase);
     assert.ok(camera.position.y>COUNTER_TOP+.15&&camera.position.y<2.65,phase);
    }
    workPage.frameWork(false);
    assert.ok(camera.position.distanceTo(reset)<1e-8,phase);
   }
  });
 }
 check('背景布置只显示已购环境道具并原子写入',()=>{
  let persisted;
  global.wx={setStorageSync:(_key,value)=>{persisted=JSON.parse(value);}};
  const save={owned:['bunting','figure'],envOn:{wallArt:true,bunting:true}};
  assert.deepEqual(storage.environmentOptions(save),[{key:'bunting',name:'三角彩旗',image:'/images/shop/bunting.jpg',on:true}]);
  assert.equal(storage.toggleEnvironment(save,'wallArt'),null);
  const next=storage.toggleEnvironment(save,'bunting');
  assert.equal(next.envOn.bunting,false);
  assert.equal(persisted.envOn.bunting,false);
  assert.equal(save.envOn.bunting,true);
  global.wx.setStorageSync=()=>{throw new Error('storage unavailable');};
  assert.equal(storage.toggleEnvironment(save,'bunting'),null);
  assert.equal(save.envOn.bunting,true);
 });
 console.log(`通过 ${passed} 项，失败 0 项`);
})().catch(error=>{console.error(error);process.exitCode=1;});
