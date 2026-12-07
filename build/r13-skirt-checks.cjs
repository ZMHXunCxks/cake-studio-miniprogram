const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),Module=require('module');
const THREE=require('../miniprogram/pages/kitchen/libs/three.js');
const sourceFile=path.resolve(__dirname,'../miniprogram/pages/kitchen/core/bakery-room.js');
const beforeSource=fs.readFileSync(path.join(__dirname,'r13-room-before.txt'),'utf8');
const baseline=new Module(sourceFile,module);baseline.filename=sourceFile;baseline.paths=module.paths;baseline._compile(beforeSource,sourceFile);
const build=require(sourceFile).buildRoom;
function room(builder){const scene=new THREE.Scene(),walls=builder(THREE,scene,.9,new THREE.MeshStandardMaterial());scene.updateMatrixWorld(true);return {scene,walls}}
const before=room(baseline.exports.buildRoom),after=room(build),checks=[];
function check(name,run){try{run();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:e.message})}}
function hit(wall,x,y){const local=new THREE.Vector3(x,y,0),point=wall.localToWorld(local),normal=new THREE.Vector3(0,0,1).transformDirection(wall.matrixWorld);return new THREE.Raycaster(point.clone().addScaledVector(normal,.3),normal.clone().negate()).intersectObject(wall,false)[0]}
const height=2.85,band=height*17/512;
check('窗墙墙脚改采已有后墙踢脚线，且同高',()=>{for(const fraction of [.1,.5,.9])for(const x of [-2.299,0,2.299]){const h=hit(after.walls[1],x,-height/2+band*fraction);assert.ok(h);assert.ok(h.uv.x<.5,'墙脚仍采缺失线条的窗墙区域');assert.ok(h.uv.y>=.5&&h.uv.y<=.5+17/512*.4995)}});
check('窗墙墙脚以上原贴图位置保持一致',()=>{for(const x of [-2,0,2])for(const y of [-height/2+band+.001,0,1.4]){const a=hit(before.walls[1],x,y),b=hit(after.walls[1],x,y);assert.ok(a&&b);assert.ok(a.uv.distanceTo(b.uv)<1e-7)}});
check('其余三墙几何和 UV 完全一致',()=>{for(const i of [0,2,3])for(const key of ['position','uv','normal'])assert.deepEqual(Array.from(after.walls[i].geometry.attributes[key].array),Array.from(before.walls[i].geometry.attributes[key].array))});
check('新线条贴墙，独立出墙厚度为 0',()=>{const a=after.walls[1].geometry.attributes.position;for(let i=0;i<a.count;i++)assert.equal(a.getZ(i),0)});
check('转角端点覆盖到墙边，无缝隙或重叠面',()=>{const wall=after.walls[1];for(const x of [-2.29999,2.29999])for(const y of [-height/2+.00001,-height/2+band-.00001,-height/2+band+.00001])assert.equal(new THREE.Raycaster(wall.localToWorld(new THREE.Vector3(x,y,.1)),new THREE.Vector3(-1,0,0)).intersectObject(wall).length,1)});
check('没有新增墙对象或材质，也没有恢复 door-sill',()=>{assert.equal(after.walls.length,4);assert.equal(after.walls[1].material,after.walls[0].material);assert.equal(after.scene.getObjectByName('door-sill'),undefined);assert.equal(after.scene.getObjectByName('bakery-room').children.length,before.scene.getObjectByName('bakery-room').children.length)});
const report={passed:checks.filter(c=>c.pass).length,total:checks.length,checks};fs.writeFileSync(path.join(__dirname,process.argv.includes('--before')?'r13-checks-before.json':'r13-checks-after.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));process.exitCode=report.passed===report.total?0:1;
