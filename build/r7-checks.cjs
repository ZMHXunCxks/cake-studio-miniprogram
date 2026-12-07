const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const crypto = require('node:crypto')
const ROOT = path.resolve(__dirname, '..')
const file = path.join(ROOT, 'miniprogram/pages/kitchen/core/prop-bread-cabinet.js')
const localRequire = createRequire(file)
const THREE = localRequire('../libs/three.js')
const source = fs.readFileSync(file, 'utf8')
const results = []
function check(name, fn) { fn(); results.push({ name, passed:true }) }
function load(text, canvasImage) {
  const box = {module:{exports:{}},console,wx:{createOffscreenCanvas:()=>({
    width:1,height:1,createImage(){return {}},getContext(){return {
      drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(4)})
    }}
  })},require:id=>id==='./canvas-image.js'&&canvasImage?{loadCanvasImage:canvasImage}:localRequire(id)}
  vm.runInNewContext(text+'\nmodule.exports._prototypes=breadPrototypes;module.exports._tiles=BREAD_TILES;',box)
  return box.module.exports
}
const mod = load(source)
const resources = Object.fromEntries(['atlas','normal','surface','linenAtlas','linenNormal','linenSurface','woodMap'].map(k=>[k,new THREE.Texture()]))
const cab = mod.createBreadCabinet(THREE,resources)
const records = cab.userData.breads
const meshes = cab.children.filter(o=>o.isMesh)
const prototypes = mod._prototypes(THREE)
const types = Object.keys(prototypes)
check('八类原型齐全',()=>assert.equal(types.length,8))
check('前三款对应新图第一行前三格',()=>assert.deepEqual(['baguette','round','croissant'].map(k=>mod._tiles[k][0]),[0,1,2]))
check('全部原型UV有限且在各自4×2格内',()=>{
  for(const [name,g] of Object.entries(prototypes)) {
    const tile=mod._tiles[name][0],uv=g.attributes.uv,c=tile%4,r=Math.floor(tile/4)
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i),v=uv.getY(i)
      assert(Number.isFinite(u)&&Number.isFinite(v))
      assert(u>c/4&&u<(c+1)/4&&v>r/2&&v<(r+1)/2)
    }
  }
})
check('法线有限且长度接近1',()=>{
  for(const g of Object.values(prototypes)) {
    const n=g.attributes.normal
    for(let i=0;i<n.count;i++)assert(Math.abs(Math.hypot(n.getX(i),n.getY(i),n.getZ(i))-1)<1e-5)
  }
})
check('总数18且八类均出现',()=>{assert.equal(records.length,18);assert.equal(new Set(records.map(r=>r.type)).size,8)})
check('三层各6个且各含6类',()=>{
  for(let i=0;i<3;i++){const row=records.filter(r=>r.shelf===i);assert.equal(row.length,6);assert.equal(new Set(row.map(r=>r.type)).size,6)}
})
check('层板占用保持65%且无食物AABB相交',()=>{
  for(let i=0;i<3;i++){
    assert(Math.abs(cab.userData.shelfOccupancy[i].occupancy-.65)<1e-8)
    const row=records.filter(r=>r.shelf===i)
    for(let j=1;j<row.length;j++)assert(row[j].min[0]-row[j-1].max[0]>=.005-1e-7)
  }
})
check('食物不穿柜板，底部支撑间隙0.5mm，层间净空保留',()=>{
  for(const rec of records){
    assert(rec.min[0]>=-.56-1e-7&&rec.max[0]<=.56+1e-7)
    assert(rec.min[2]>=-.142-1e-7&&rec.max[2]<=.15+1e-7)
    assert(Math.abs(rec.min[1]-rec.supportY-.0005)<1e-6)
    const roof=rec.shelf<2?cab.getObjectByName('bread-cabinet-shelf-'+(rec.shelf+1)).position.y-.018:.29
    assert(roof-rec.max[1]>.03)
  }
})
check('柜顶1.64m，单个Box3碰撞盒，interactive=false',()=>{
  assert(Math.abs(cab.userData.collisionBox.max.y-1.64)<1e-6)
  assert(cab.userData.collisionBox.isBox3)
  assert.equal(cab.userData.interactive,false)
  cab.traverse(o=>{if(o.isMesh)assert.equal(o.userData.interactive,false)})
})
check('5个渲染网格、柜体三角数2048、不增加实时灯',()=>{
  assert.equal(meshes.length,5)
  assert.equal(meshes.reduce((s,m)=>s+(m.geometry.index?.count||m.geometry.attributes.position.count)/3,0),2048)
  cab.traverse(o=>assert(!o.isLight))
})
check('内衬用旧图集，面包法线强度0.6',()=>{
  const bread=cab.getObjectByName('BC_bread_merged'),linen=cab.getObjectByName('BC_linen_merged')
  assert.equal(bread.material.map,resources.atlas)
  assert.equal(linen.material.map,resources.linenAtlas)
  assert.deepEqual(bread.material.normalScale.toArray(),[.6,.6])
})
check('柜框几何与上一阶段逐字节一致',()=>{
  const old=JSON.parse(fs.readFileSync(path.join(ROOT,'build/r7-baseline.json'),'utf8')).source
  const oldBox={module:{exports:{}},console,require:localRequire};vm.runInNewContext(old,oldBox)
  const oldCab=oldBox.module.exports.createBreadCabinet(THREE,resources)
  const a=oldCab.getObjectByName('BC_cabinet_frame').geometry,b=cab.getObjectByName('BC_cabinet_frame').geometry
  for(const k of Object.keys(a.attributes))assert.deepEqual(Array.from(a.attributes[k].array),Array.from(b.attributes[k].array))
  assert.equal(!!a.index,!!b.index)
  if(a.index)assert.deepEqual(Array.from(a.index.array),Array.from(b.index.array))
  assert.deepEqual(oldCab.position.toArray(),cab.position.toArray())
  assert.deepEqual(oldCab.rotation.toArray(),cab.rotation.toArray())
})
check('色图预算≤55KiB，三个新图均为2的幂尺寸',()=>{
  const recipe=JSON.parse(fs.readFileSync(path.join(ROOT,'build/r7-material-recipe.json'),'utf8'))
  assert(recipe.files[0].bytes<=55*1024)
  for(const f of recipe.files)for(const n of f.size)assert((n&(n-1))===0)
  const raw=fs.readFileSync(path.join(ROOT,'docs/ref/bread-atlas-r7-raw.png'))
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),recipe.sourceSHA256)
})
async function verifyLoader(){
  let requests=0
  const module=load(source,async(canvas,url)=>{requests++;return url.includes('r7')?{width:url.includes('surface')?256:512,height:url.includes('surface')?128:256}:{width:url.includes('normal')?1024:url.includes('surface')?256:512,height:url.includes('normal')?1024:url.includes('surface')?256:512}})
  const scene=new THREE.Scene(),wood=new THREE.Texture(),shelf=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({map:wood}));shelf.name='back-wall-shelf';scene.add(shelf)
  const page={scene,_disposed:false},res=await module.loadBreadCabinetMaterials(page,THREE)
  const maps=['atlas','normal','surface','linenAtlas','linenNormal','linenSurface'];let disposed=0,borrowed=0
  maps.forEach(k=>res[k].addEventListener('dispose',()=>disposed++));wood.addEventListener('dispose',()=>borrowed++)
  check('加载器按实际尺寸读新图，旧内衬资源独立',()=>{assert.equal(requests,6);assert.equal(res.atlas.image.width,512);assert.equal(res.atlas.image.height,256);assert.equal(res.linenNormal.image.width,1024)})
  assert.equal(await module.loadBreadCabinetMaterials(page,THREE),res)
  check('缓存命中不重复加载',()=>assert.equal(requests,6))
  res.dispose();res.dispose()
  check('6张自有贴图只释放一次，不释放借用木纹',()=>{assert.equal(disposed,6);assert.equal(borrowed,0);assert.equal(res.disposed,true)})
}
verifyLoader().then(()=>{
  Object.values(prototypes).forEach(g=>g.dispose())
  fs.writeFileSync(path.join(ROOT,'build/r7-focused-checks.json'),JSON.stringify({passed:results.length,total:results.length,checks:results},null,2))
  for(const r of results)console.log('PASS '+r.name)
  console.log('通过 '+results.length+'/'+results.length)
}).catch(e=>{console.error(e.stack);process.exitCode=1})
