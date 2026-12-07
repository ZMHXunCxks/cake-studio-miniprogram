const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto')
const {createRequire}=require('node:module')
const ROOT=path.resolve(__dirname,'..'),FILE=path.join(ROOT,'miniprogram/pages/kitchen/core/prop-dessert-cabinet.js')
const req=createRequire(FILE),THREE=req('../libs/three.js'),source=fs.readFileSync(FILE,'utf8')
const results=[]
function check(name,fn){fn();results.push({name,passed:true})}
function load(imageLoader){
  const box={module:{exports:{}},console,require:id=>id==='./canvas-image.js'&&imageLoader?{loadCanvasImage:imageLoader}:req(id),
    wx:{createOffscreenCanvas:()=>({width:1,height:1,createImage(){return {}},getContext(){return{drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(4)})}}})}}
  vm.runInNewContext(source+'\nmodule.exports._prototypes=dessertPrototypes;module.exports._tiles=DESSERT_TILES;',box)
  return box.module.exports
}
const module8=load(),breadModule=req('./prop-bread-cabinet.js')
const maps=Object.fromEntries(['atlas','normal','surface','linenAtlas','linenNormal','linenSurface','woodMap'].map(k=>[k,new THREE.Texture()]))
const bread=breadModule.createBreadCabinet(THREE,maps)
function hashGeometry(g){return Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,crypto.createHash('sha256').update(new Uint8Array(a.array.buffer,a.array.byteOffset,a.array.byteLength)).digest('hex')]))}
const breadHashBefore=hashGeometry(bread.getObjectByName('BC_cabinet_frame').geometry)
const cabinet=module8.createDessertCabinet(THREE,maps,bread),records=cabinet.userData.desserts
const meshes=cabinet.children.filter(o=>o.isMesh),prototypes=module8._prototypes(THREE)
check('八类甜品、9组，马卡龙为3只一组',()=>{assert.equal(Object.keys(prototypes).length,8);assert.equal(records.length,9);assert.equal(new Set(records.map(r=>r.type)).size,8);assert.equal(records.find(r=>r.type==='macaron').macaronCount,3)})
check('三层各3组、每层至少2类',()=>{for(let i=0;i<3;i++){const r=records.filter(v=>v.shelf===i);assert.equal(r.length,3);assert(new Set(r.map(v=>v.type)).size>=2)}})
check('八格UV有限且不跨格',()=>{for(const [type,g]of Object.entries(prototypes)){const t=module8._tiles[type][0],uv=g.attributes.uv;for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=uv.getY(i);assert(Number.isFinite(u)&&Number.isFinite(v));assert(u>(t%4)/4&&u<(t%4+1)/4);assert(v>Math.floor(t/4)/2&&v<(Math.floor(t/4)+1)/2)}}})
check('所有原型法线为单位向量',()=>{for(const g of Object.values(prototypes)){const a=g.attributes.normal;for(let i=0;i<a.count;i++)assert(Math.abs(Math.hypot(a.getX(i),a.getY(i),a.getZ(i))-1)<1e-5)}})
check('甜品和餐盘合并，整柜4个渲染网格',()=>{assert.equal(meshes.length,4);assert(cabinet.getObjectByName('DC_desserts_and_plates'));assert(!cabinet.getObjectByName('DC_plates'))})
check('原面包柜几何和材质未被克隆操作修改',()=>{assert.deepEqual(hashGeometry(bread.getObjectByName('BC_cabinet_frame').geometry),breadHashBefore);assert.equal(bread.getObjectByName('BC_cabinet_frame').material.map,maps.woodMap)})
check('外廓0.8×0.3×0.62m，顶1.64m且≤1.70m',()=>{const b=cabinet.userData.collisionBox,s=b.getSize(new THREE.Vector3());assert(Math.abs(s.x-.3)<1e-6&&Math.abs(s.y-.62)<1e-6&&Math.abs(s.z-.8)<1e-6);assert(Math.abs(b.max.y-1.64)<1e-6&&b.max.y<=1.7)})
check('两柜不相交，间距5cm',()=>{const b=cabinet.userData.collisionBox;assert(!b.intersectsBox(bread.userData.collisionBox));assert(Math.abs(b.min.z-bread.userData.collisionBox.max.z-.05)<1e-6)})
check('餐盘与甜品支撑、层间净空和柜内范围有效',()=>{for(const r of records){assert(Math.abs(r.plateMin[1]-r.supportY-.0005)<1e-7);assert(Math.abs(r.min[1]-r.plateMax[1])<1e-6);assert(r.plateMin[0]>-.373334&&r.plateMax[0]<.373334);assert(r.plateMin[2]>-.142&&r.plateMax[2]<.15);const roof=r.shelf<2?cabinet.getObjectByName('dessert-cabinet-shelf-'+(r.shelf+1)).position.y-.018:.29;assert(roof-r.max[1]>.03)}})
check('甜品底面顶点均由托板或圆盘承托',()=>{for(const r of records){const g=prototypes[r.type].clone();g.rotateY(r.yawDegrees*Math.PI/180);g.computeBoundingBox();const b=g.boundingBox,a=g.attributes.position,cx=(r.plateMin[0]+r.plateMax[0])/2,cz=(r.plateMin[2]+r.plateMax[2])/2,rx=(r.plateMax[0]-r.plateMin[0])/2,rz=(r.plateMax[2]-r.plateMin[2])/2;for(let i=0;i<a.count;i++){if(a.getY(i)>b.min.y+1e-6)continue;const x=(a.getX(i)+r.min[0]-b.min.x-cx)/rx,z=(a.getZ(i)+r.min[2]-b.min.z-cz)/rz;if(r.plateShape==='rectangle')assert(Math.abs(x)<=1.00001&&Math.abs(z)<=1.00001);else assert(x*x+z*z<=Math.cos(Math.PI/12)**2+1e-5,r.type+' 底面超出圆盘')}g.dispose()}})
check('层板占用65%，餐盘无AABB相交',()=>{for(let i=0;i<3;i++){assert(Math.abs(cabinet.userData.shelfOccupancy[i].occupancy-.65)<1e-8);const a=records.filter(r=>r.shelf===i);for(let j=1;j<a.length;j++)assert(a[j].plateMin[0]>a[j-1].plateMax[0]+.012)}})
check('单个碰撞盒且全部interactive=false',()=>{assert(cabinet.userData.collisionBox.isBox3);assert.equal(cabinet.userData.interactive,false);cabinet.traverse(o=>{if(o.isMesh)assert.equal(o.userData.interactive,false)})})
check('暖光片FFD9A0、0.6、additive，不新增Light',()=>{const m=cabinet.getObjectByName('DC_glow').material;assert.equal(m.color.getHexString(),'ffd9a0');assert.equal(m.opacity,.6);assert.equal(m.blending,THREE.AdditiveBlending);cabinet.traverse(o=>assert(!o.isLight))})
check('新柜1028三角面，两柜相对原2404净增672≤3000',()=>{const count=o=>o.children.filter(m=>m.isMesh).reduce((s,m)=>s+(m.geometry.index?.count||m.geometry.attributes.position.count)/3,0);assert.equal(count(cabinet),1028);assert.equal(count(cabinet)+count(bread)-2404,672)})
check('法线强度0.6，木纹为借用贴图',()=>{assert.deepEqual(cabinet.getObjectByName('DC_desserts_and_plates').material.normalScale.toArray(),[.6,.6]);assert.equal(cabinet.getObjectByName('DC_cabinet_frame').material.map,maps.woodMap)})
check('色图≤55KiB，三张新图尺寸兼容WebGL1',()=>{const r=JSON.parse(fs.readFileSync(path.join(ROOT,'build/r8-material-recipe.json'),'utf8'));assert(r.files[0].bytes<=55*1024);for(const f of r.files)for(const n of f.size)assert((n&(n-1))===0)})
check('scene-decor仅增加导入、加载和挂载调用',()=>{const before=JSON.parse(fs.readFileSync(path.join(ROOT,'build/r8-baseline.json'),'utf8')).sceneDecorSource.replace(/\r\n/g,'\n');let now=fs.readFileSync(path.join(ROOT,'miniprogram/pages/kitchen/core/scene-decor.js'),'utf8').replace(/\r\n/g,'\n');now=now.replace("const { createDessertCabinet, loadDessertCabinetMaterials } = require('./prop-dessert-cabinet.js')\n",'').replace("  const dessertCabinet = await loadDessertCabinetMaterials(page, THREE)\n  if (dessertCabinet) textures.dessertCabinet = dessertCabinet\n",'').replace("  const breadCabinet = createBreadCabinet(THREE, textures.breadCabinet)\n  group.add(breadCabinet)\n  const dessertCabinet = createDessertCabinet(THREE, textures.dessertCabinet, breadCabinet)\n  if (dessertCabinet) group.add(dessertCabinet)","  group.add(createBreadCabinet(THREE, textures.breadCabinet))");assert.equal(now,before)})
async function loaderChecks(){
  let requests=0
  const mod=load(async(c,url)=>{requests++;return{width:url.includes('normal')||url.includes('surface')?256:512,height:url.includes('normal')||url.includes('surface')?128:256}})
  const scene=new THREE.Scene(),shelf=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({map:maps.woodMap}));shelf.name='back-wall-shelf';scene.add(shelf)
  const page={scene,_disposed:false},res=await mod.loadDessertCabinetMaterials(page,THREE);let disposed=0,borrowed=0
  for(const k of ['atlas','normal','surface'])res[k].addEventListener('dispose',()=>disposed++)
  maps.woodMap.addEventListener('dispose',()=>borrowed++)
  check('加载器按实际尺寸解码，3张贴图均就绪',()=>{assert.equal(requests,3);assert.equal(res.atlas.image.width,512);assert.equal(res.normal.image.width,256);assert.equal(page._dessertCabinetTextureStatus,'ready')})
  assert.equal(await mod.loadDessertCabinetMaterials(page,THREE),res)
  check('缓存命中不重复加载',()=>assert.equal(requests,3))
  res.dispose();res.dispose()
  check('3张自有贴图只释放一次，不释放共享木纹',()=>{assert.equal(disposed,3);assert.equal(borrowed,0)})
  const before=requests;assert.equal(await mod.loadDessertCabinetMaterials({scene,_disposed:true},THREE),null)
  check('页面退出后不再请求图像',()=>assert.equal(requests,before))
}
loaderChecks().then(()=>{Object.values(prototypes).forEach(g=>g.dispose());for(const r of results)console.log('PASS '+r.name);console.log('通过 '+results.length+'/'+results.length);fs.writeFileSync(path.join(ROOT,'build/r8-focused-checks.json'),JSON.stringify({passed:results.length,total:results.length,checks:results},null,2))}).catch(e=>{console.error(e.stack);process.exitCode=1})
