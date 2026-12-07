const assert=require('node:assert/strict');
const fs=require('fs');
const THREE=require('../miniprogram/pages/kitchen/libs/three.js');
const {buildKitchen}=require('../miniprogram/pages/kitchen/core/scene-kitchen.js');
global.Page=config=>{global.pageConfig=config};
require('../miniprogram/pages/kitchen/kitchen.js');
const checks=[];
function check(name,run){try{const data=run();checks.push({name,pass:true,data});}catch(e){checks.push({name,pass:false,error:e.message});}}
function fixture(phase,width=390,height=442){
 const ctx=buildKitchen(THREE),p=Object.assign(Object.create(pageConfig),ctx);
 p.data={phase,ready:true,viewMode:false,turnSpeed:0};p.width=width;p.height=height;
 p.setData=function(patch){Object.assign(this.data,patch)};
 p.camera.aspect=width/height;p.camera.updateProjectionMatrix();p.camera.rotation.order='YXZ';p.camera.lookAt(ctx.target);
 p.cameraHome=p.camera.position.clone();p.basePitch=p.camera.rotation.x;p.baseYaw=p.camera.rotation.y;
 p.bagHome=p.bag.position.clone();p.bagHomeRot=p.bag.rotation.clone();
 p.resetRosetteMotion(true);p.clearMask=()=>{};
 const tex=new THREE.Texture();p.asmMasks=Object.fromEntries(['discRidge','discSmooth','sideRidge','sideSmooth'].map(k=>[k,{tex}]));
 p.sliceAnims=[];p.frameWork(false);return p;
}
function inspect(p){
 p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld(true);
 const bounds=new THREE.Box3().setFromObject(p.bag),center=bounds.getCenter(new THREE.Vector3()).project(p.camera);
 const min=[Infinity,Infinity],max=[-Infinity,-Infinity];
 for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){const v=new THREE.Vector3(x,y,z).project(p.camera);min[0]=Math.min(min[0],v.x);min[1]=Math.min(min[1],v.y);max[0]=Math.max(max[0],v.x);max[1]=Math.max(max[1],v.y);}
 return {visible:p.bag.visible,position:p.bag.position.toArray(),center:center.toArray(),min,max};
}
function assertIdle(p){const s=inspect(p);assert.equal(s.visible,true);assert.ok(s.center[0]>=.5&&s.center[0]<=.6,'待机画心横向应在 0.5–0.6，实际 '+s.center[0]);assert.ok(s.min[0]>0&&s.max[0]<1&&s.min[1]>-1&&s.max[1]<1,'完整袋体须在画面内且不遮中心：'+JSON.stringify(s));return s;}
for(const phase of ['fill1Pipe','fill2Pipe'])for(const [width,height] of [[390,442],[320,360],[844,200]]){
 check(phase+' '+width+'×'+height+' 入场完整可见',()=>{const p=fixture(phase,width,height);p.bag.visible=false;p.beginPipeStage(phase);return assertIdle(p)});
 check(phase+' '+width+'×'+height+' 松手返回可见待机位',()=>{const p=fixture(phase,width,height);p.beginPipeStage(phase);p.creamStroke={start:0,lastPaint:1,release:10,point:new THREE.Vector3(0,1,0),normal:new THREE.Vector3(0,1,0)};p.gesture=null;p.advanceCreamStroke(500);assert.equal(p.creamStroke,null);return assertIdle(p)});
}
check('coatPipe 松手仍沿用原隐藏行为',()=>{const p=fixture('coatPipe');p.creamStroke={start:0,lastPaint:1,release:10,point:new THREE.Vector3(0,1,0),normal:new THREE.Vector3(0,1,0)};p.advanceCreamStroke(500);assert.equal(p.bag.visible,false)});
check('待机位置跟随相机及画布比例变化，不移动相机',()=>{const p=fixture('fill1Pipe');p.beginPipeStage();p.camera.aspect=.75;p.camera.updateProjectionMatrix();p.frameWork(false);p.dragCamera(30,-10);const before=p.camera.matrixWorld.toArray();p.advanceLayers(0);const data=assertIdle(p);assert.deepEqual(p.camera.matrixWorld.toArray(),before);return data});
const report={checks,passed:checks.filter(c=>c.pass).length,total:checks.length};
const dest=process.argv.includes('--before')?'r10-idle-before.json':'r10-idle-after.json';
fs.writeFileSync(require('path').join(__dirname,dest),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));process.exitCode=report.passed===report.total?0:1;
