const fixed = require('./fixed-pixels.js')
const { wx } = require('../../../runtime/platform.js')
const THREE = require('../libs/three.js')
const { GLTFLoader } = require('../libs/gltf-loader.js')
const { disposeScene } = require('./dispose-scene.js')
const { contactShadows } = require('./render-style.js')
const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { cakeGeometry, cakeSliceGeometry } = require('./cake-geometry.js')
const { buildTurntable, buildDrawerSet, buildPackage, buildEggTray } = require('./runtime-models.js')
const { COUNTER_Z, fitShelfItems } = require('./scene-kitchen.js')

function texture(key, sample, size = 128) {
  const bytes = fixed.read(key,()=>{
    const bytes = new Uint8Array(size * size * 4)
    for (let y=0;y<size;y++) for(let x=0;x<size;x++) bytes.set(sample(x,y),4*(y*size+x))
    return bytes
  })
  const t = new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat)
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true
  return t
}
// 仅原始外表皮使用金黄材质。切开的平面直接沿用内胚分组。
function goldenSliceGeometry(height, crowned = false) {
  const geometry = cakeSliceGeometry(THREE, height, crowned)
  if (crowned) return geometry
  const position = geometry.attributes.position, index = geometry.index
  const crust = [], crumb = []
  for (const group of geometry.groups) {
    for (let k = group.start; k < group.start + group.count; k += 3) {
      const a = index.getX(k), b = index.getX(k + 1), c = index.getX(k + 2)
      const top = [a, b, c].every(i => Math.abs(position.getY(i) - height / 2) < 1e-7)
      ;(top || group.materialIndex === 0 ? crust : crumb).push(a, b, c)
    }
  }
  geometry.setIndex(crust.concat(crumb))
  geometry.clearGroups()
  geometry.addGroup(0, crust.length, 0)
  geometry.addGroup(crust.length, crumb.length, 1)
  return geometry
}

function createAssetKit(scene) {
  const wood=texture('wood',(x,y)=>{const warp=Math.sin(x*.045)*1.9+Math.sin(x*.017+y*.006)*2.2,fine=Math.sin((y+warp)*.55)*3.2+Math.sin((y+warp)*1.35+1.7)*1.4,fleck=Math.sin(x*.21+y*.09)*1.2+Math.sin(x*.53-y*.17)*.8,seam=y%40<2?-10:0,light=Math.max(0,1-Math.hypot((x-38)/70,(y-62)/58));return [158+fine+fleck+light*22+seam,108+fine*.72+fleck+light*20+seam*.7,64+fine*.45+light*16+seam*.4,255]})
  const cloth=texture('cloth',(x,y)=>{const thread=1.1*Math.sin(x*Math.PI/2)+1.1*Math.sin(y*Math.PI/2);return [232+thread,222+thread,203+thread,255]})
  const crumb=texture('crumb',(x,y)=>{const h=((Math.imul(x+17,73856093)^Math.imul(y+7,19349663))>>>0)%1000;const v=h<90?155+h/8:235+h/70;return [v,v*.985,v*.96,255]})
  const ovenGlow=texture('ovenGlow',(x,y)=>{const u=x/127,v=y/127;const core=Math.max(0,1-Math.hypot((u-.5)*1.55,(v-.55)*1.2));const val=.34+.66*core;return [255*val,244*val,232*val,255]})
  const woodBump=wood.clone(),clothBump=cloth.clone(),crumbBump=crumb.clone()
  for(const map of [woodBump,clothBump,crumbBump])map.colorSpace=THREE.NoColorSpace
  const staticGroups=new Set(['bowl_a','bowl_b','milk_shell','oil_shell','flour_shell','shelf','table','cloth','cabinet','cake_slice','scale','spatula','serrated','whisk','fold_spatula','turntable_model','pan_model','whole_sponge','egg_tray','art_frame'])
  const kit={scene,textures:[wood,woodBump,cloth,clothBump,crumb,crumbBump,ovenGlow],create(name){
    const source=scene.getObjectByName(name)
    if(!source)throw new Error('模型缺少部件：'+name)
    const root=source.clone(true)
    // Keep the cream cloth as a central cutting runner, exposing the walnut tabletop around it.
    if(name==='cloth')root.scale.set(.34,1,.62)
    // 移除 GLB 自带的旧抽屉把手（改用参考图的铜色杯形拉手）
    if(name==='table'){
      const stale=[]
      root.traverse(o=>{if(/^drawer_handle/.test(o.name))stale.push(o)})
      for(const o of stale)o.removeFromParent()
    }
    root.traverse(o=>{
      if(!o.isMesh)return
      o.geometry=o.geometry.clone();o.material=o.material.clone()
      const decode=o.userData.positionDecode
      if(decode){
        const encoded=o.geometry.attributes.position
        const restored=new Float32Array(encoded.count*3)
        for(let i=0;i<encoded.count;i++){
          restored[3*i]=encoded.getX(i)*decode.radius[0]+decode.center[0]
          restored[3*i+1]=encoded.getY(i)*decode.radius[1]+decode.center[1]
          restored[3*i+2]=encoded.getZ(i)*decode.radius[2]+decode.center[2]
        }
        o.geometry.setAttribute('position',new THREE.BufferAttribute(restored,3))
        o.geometry.boundingBox=null
        o.geometry.boundingSphere=null
        o.position.fromArray(decode.translation)
        o.scale.fromArray(decode.scale)
      }
      const normal=o.geometry.attributes.normal
      if(normal&&normal.isInterleavedBufferAttribute){const packed=new THREE.BufferAttribute(new Int8Array(normal.count*3),3,true);for(let i=0;i<normal.count;i++)packed.setXYZ(i,normal.getX(i),normal.getY(i),normal.getZ(i));o.geometry.setAttribute('normal',packed)}
      if(o.name==='bag-cloth'){const n=o.geometry.attributes.normal,values=new Float32Array(n.count*3);for(let i=0;i<n.count;i++)values.set([n.getX(i),n.getY(i),n.getZ(i)],i*3);o.geometry.setAttribute('normal',new THREE.BufferAttribute(values,3))}
      const p=o.geometry.attributes.position
      if(!o.geometry.attributes.uv){
        const uv=new Float32Array(p.count*2)
        for(let i=0;i<p.count;i++){
          if(name==='cake_slice') {const top=Math.abs(p.getY(i))>.022;uv[i*2]=top?p.getX(i)/.30+.5:Math.atan2(p.getX(i),p.getZ(i))/Math.PI/2+.5;uv[i*2+1]=top?p.getZ(i)/.30+.5:p.getY(i)/.048+.5}
          else {uv[i*2]=p.getX(i)*6;uv[i*2+1]=p.getZ(i)*6+p.getY(i)*5}
        }
        o.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2))
      }
      const mat=o.material
      if(mat.isMeshStandardMaterial)mat.envMapIntensity=.55
      if(mat.name==='ivory_glaze'){mat.color.setHex(0xfff0d8);mat.metalness=0;mat.roughness=.42;mat.envMapIntensity=.45}
      if(mat.name==='sage_enamel'){mat.color.setHex(0xf2e3c8);mat.metalness=0;mat.roughness=.46;mat.envMapIntensity=.42}
      if(mat.name==='sage_wood'){mat.color.setHex(0x8b5737);mat.metalness=0;mat.roughness=.66;mat.bumpMap=woodBump;mat.bumpScale=.00022;mat.envMapIntensity=.30}
      if(mat.name==='painted_ivory'){mat.color.setHex(0xe7d7bb);mat.metalness=0;mat.roughness=.74;mat.envMapIntensity=.40}
      if(mat.name==='cake_surface'){mat.roughness=.82;mat.metalness=0}
      if(/oak/.test(mat.name)){mat.map=wood;mat.color.setHex(mat.name==='oak_edge'?0xcab59b:0xffffff);mat.bumpMap=woodBump;mat.bumpScale=.0007;mat.roughness=.78;mat.envMapIntensity=.30}
      if(mat.name==='warm_copper'){mat.metalness=.55;mat.roughness=.38;mat.envMapIntensity=.45}
      if(mat.name==='oven_interior'){mat.color.setHex(0x5b3420);mat.roughness=.88;mat.metalness=0;mat.emissive.setHex(0x3a1a0c);mat.emissiveIntensity=.45;mat.envMapIntensity=.20}
      if(mat.name==='ivory_linen'){
        mat.map=cloth;mat.bumpMap=clothBump;mat.bumpScale=.00018;mat.side=THREE.DoubleSide
        if(name==='cloth'){mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-1}
      }
      if(mat.name==='cake_surface'){mat.map=crumb;mat.bumpMap=crumbBump;mat.bumpScale=.00045}
      if(mat.transparent){mat.depthWrite=false;mat.side=THREE.DoubleSide}
      if(/linen|sage_wood|leaf_|painted_ivory/.test(mat.name))mat.side=THREE.DoubleSide
      if(/tool_steel|brushed_metal|warm_copper/.test(mat.name)){mat.metalness=.30;mat.roughness=.34}
      if(mat.name==='oven_glow'){o.material=new THREE.MeshBasicMaterial({color:mat.color,map:ovenGlow,toneMapped:false,side:THREE.DoubleSide});mat.dispose()}
      if(mat.name==='oven_lamp'){o.material=new THREE.MeshBasicMaterial({color:mat.color,toneMapped:false,side:THREE.DoubleSide});mat.dispose()}
      o.updateMatrix();o.matrixAutoUpdate=false
      o.userData.assetModel=name
    })
    // Bake child transforms and batch static pieces sharing one material.
    root.updateMatrixWorld(true)
    const buckets=new Map(),inverse=root.matrixWorld.clone().invert()
    root.traverse(o=>{if(o.isMesh&&staticGroups.has(name)){const key=o.material.name;const items=buckets.get(key)||[];items.push(o);buckets.set(key,items)}})
    for(const items of buckets.values()){
      if(items.length<2)continue
      for(const o of items)o.geometry.applyMatrix4(inverse.clone().multiply(o.matrixWorld))
      const geometry=mergeGeometries(items.map(o=>o.geometry),false)
      if(!geometry)throw new Error('模型静态合批失败：'+name)
      const merged=new THREE.Mesh(geometry,items[0].material);merged.name=(items.find(o=>/^(paper_bag|milk_body|oil_body)$/.test(o.name))||items[0]).name;merged.userData.partNames=items.map(o=>o.name);merged.userData.assetModel=name
      for(const [i,o]of items.entries()){o.removeFromParent();o.geometry.dispose();if(i)o.material.dispose()}
      root.add(merged)
    }
    return root
  },install(ctx){
    const remove=o=>{if(o){o.removeFromParent();disposeScene(o)}}
    // Named legacy construction slots; never infer interactive parts from dimensions.
    for(const name of ['legacy-worktop','legacy-table-body','legacy-ingredient-shelf','counter-cloth','legacy-contact-shadow'])remove(ctx.scene.getObjectByName(name))
    const counterTable = this.create('table')
    counterTable.position.z = COUNTER_Z
    ctx.scene.add(counterTable)
    // 台面下三组抽屉：参考图的外框 + 木纹内芯 + 铜色杯形拉手
    const drawerSet = buildDrawerSet(this.textures[0])
    drawerSet.position.z = COUNTER_Z
    ctx.scene.add(drawerSet)
    // The one long shelf is built with room geometry; do not install the old model shelf.
    for(const [b,name]of[[ctx.bowlA,'bowl_a'],[ctx.bowlB,'bowl_b']]){remove(b.group.children[0]);b.group.add(this.create(name))}
    // 四件原料直接用 GLB 自带外壳（折口纸袋 / 山墙奶盒 / 油瓶 / 蛋托），
    // 之前用程序化低模替换，效果反而更差，这里不再替换。
    const eggs=ctx.ingredients.items.eggs
    for(const egg of ctx.ingredients.eggMeshes){egg.material.roughness=.86;egg.material.bumpMap=crumb;egg.material.bumpScale=.00006}
    fitShelfItems(THREE, ctx.ingredients)
    const replaceChildren=(target,name)=>{for(const child of target.children.slice())remove(child);const root=this.create(name);for(const child of root.children.slice())target.add(child);target.userData.assetModel=name}
    for(const [target,name]of[[ctx.oven.group,'oven'],[ctx.scale,'scale'],[ctx.bag,'piping_bag'],[ctx.nozzle,'nozzle'],[ctx.spatula,'spatula'],[ctx.serrated,'serrated']]){
      if(target.isMesh)continue
      replaceChildren(target,name)
    }
    // 烤箱玻璃门：深色半透明 + 环境反射，接近参考图的玻璃门观感
    ctx.oven.group.traverse(o=>{
      if(!o.isMesh)return
      if(/door_glass/i.test(o.name)){
        o.material=new THREE.MeshStandardMaterial({color:0x2a1a12,transparent:true,opacity:.38,roughness:.18,metalness:.05,envMapIntensity:.35,side:THREE.FrontSide,depthWrite:false})
        o.renderOrder=1
      }
    })
    // Keep the existing whisk transform and gesture logic, while giving the
    // stirring tool a full wire cage and a shaped wooden grip.
    for(const child of ctx.whisk.children.slice())remove(child)
    const wood=new THREE.MeshStandardMaterial({color:0x8c5937,roughness:.72})
    if(this.toolWood){wood.color.setHex(0xffffff);wood.map=this.toolWood;wood.bumpMap=this.toolWoodBump || null;wood.bumpScale=.00022}
    const steel=new THREE.MeshStandardMaterial({color:0xc3c8c4,metalness:.75,roughness:.26})
    const whiskGrip=new THREE.Mesh(new THREE.CylinderGeometry(.009,.012,.084,16),wood)
    whiskGrip.position.y=.107
    ctx.whisk.add(whiskGrip)
    const collar=new THREE.Mesh(new THREE.CylinderGeometry(.009,.007,.015,16),steel)
    collar.position.y=.061
    ctx.whisk.add(collar)
    const wires=[]
    for(let j=0;j<8;j++){
      const angle=j*Math.PI/8
      const points=[]
      for(let i=0;i<=24;i++){
        const t=i*Math.PI*2/24
        points.push(new THREE.Vector3(.027*Math.sin(t)*Math.cos(angle),.029+.032*Math.cos(t),.027*Math.sin(t)*Math.sin(angle)))
      }
      wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.00105,5,false))
    }
    ctx.whisk.add(new THREE.Mesh(mergeGeometries(wires,false),steel))
    wires.forEach(g=>g.dispose())
    ctx.whisk.userData.assetModel='whisk'
    // The existing nozzle reference is a Mesh. Replace its geometry without replacing identity.
    const nozzleRoot=this.create('nozzle'),nozzleMesh=nozzleRoot.getObjectByProperty('isMesh',true)
    ctx.nozzle.geometry.dispose();ctx.nozzle.geometry=nozzleMesh.geometry;ctx.nozzle.material=nozzleMesh.material;ctx.nozzle.userData.assetModel='nozzle'
    // R5：原 fold-tool 硅胶刮刀已移除。它挂在打蛋器下靠每帧切换显隐，帧序会让它
    // 残留在称料、搅蛋黄糊、打蛋白等不该出现的阶段。翻拌继续用打蛋器表现。
    ctx.oven.glowMat=ctx.oven.group.getObjectByName('oven_inner_glow').material
    ctx.oven.lampMat=ctx.oven.group.getObjectByName('status_lamp').material
    // 首次进入就点亮炉内暖光（原来从未赋值，沿用 GLB 近黑色）。暗态与 kitchen.js 的 OVEN_DARK 一致。
    ctx.oven.glowMat.color.setHex(0x1c0e07)
    ctx.oven.lampMat.color.setHex(0x5c584e)
    for(const child of ctx.turntable.children.slice())if(child!==ctx.cake)remove(child)
    const turn=buildTurntable();turn.position.y=.9;ctx.turntable.add(turn)
    const pan=this.create('pan_model').getObjectByProperty('isMesh',true)
    ctx.pan.geometry.dispose();ctx.pan.geometry=pan.geometry;ctx.pan.geometry.translate(0,-.0725,0);ctx.pan.material=pan.material
    const sponge=this.create('whole_sponge').getObjectByProperty('isMesh',true)
    ctx.sponge.geometry.dispose();ctx.sponge.geometry=cakeGeometry(THREE,.14,true)
    const layer=this.create('cake_slice').getObjectByProperty('isMesh',true)
    const old=ctx.spongeMat
    layer.material.color.copy(old.color);ctx.spongeMat=layer.material
    const cutSurface=layer.material.clone();cutSurface.color.setHex(0xffe3a7)
    for(const [index,s] of ctx.slices.entries()){
      s.geometry.dispose()
      s.geometry = index === 2 ? goldenSliceGeometry(ctx.SLICE_H, true) : cakeSliceGeometry(THREE, ctx.SLICE_H)
      s.material=[ctx.spongeMat,cutSurface];s.userData.assetModel='cake_slice'
    }
    ctx.sponge.material=ctx.spongeMat.clone()
    ctx.sponge.material.vertexColors=false
    ctx.sponge.material.needsUpdate=true
    const remainderCut=cutSurface.clone()
    remainderCut.vertexColors=false
    remainderCut.needsUpdate=true
    ctx.remainder.geometry.dispose()
    ctx.remainder.geometry=cakeSliceGeometry(THREE, ctx.SLICE_H*2)
    ctx.remainder.material=[ctx.sponge.material,remainderCut,remainderCut]
    ctx.spongeMat.vertexColors=false
    ctx.spongeMat.side=THREE.DoubleSide
    ctx.spongeMat.needsUpdate=true
    ctx.cakeFallbackMap=ctx.spongeMat.map
    ctx.cakeCrustTexture=this.cakeCrust || null
    const bakedMap=ctx.cakeCrustTexture || ctx.cakeFallbackMap
    ctx.spongeMat.map=ctx.sponge.material.map=bakedMap
    ctx.spongeMat.bumpMap=ctx.sponge.material.bumpMap=this.cakeCrustBump || null
    ctx.spongeMat.bumpScale=ctx.sponge.material.bumpScale=.00025
    cutSurface.map=remainderCut.map=this.cakeCrumb || ctx.cakeFallbackMap
    cutSurface.bumpMap=remainderCut.bumpMap=this.cakeCrumbBump || crumbBump
    cutSurface.bumpScale=remainderCut.bumpScale=.00035
    cutSurface.vertexColors=false
    cutSurface.side=THREE.DoubleSide
    cutSurface.color.setHex(0xffffff)
    remainderCut.color.setHex(0xffffff)
    cutSurface.needsUpdate=remainderCut.needsUpdate=true
    for(const surface of [ctx.outer.top,ctx.outer.side,...ctx.fillings]){surface.smooth.material.roughness=.62;surface.ridge.material.roughness=.78}
    ctx.contactShadows=contactShadows(ctx)
    ctx.assetKit=this
  },dispose(){for(const t of this.textures)t.dispose()}}
  return kit
}
let sourceBytes
function prefetchModel() {
  if(!sourceBytes) {
    const fsm=wx.getFileSystemManager()
    sourceBytes=new Promise((resolve,reject)=>{
      if(!fsm.readCompressedFile)return reject(new Error('当前微信版本不支持读取压缩模型，请升级微信后重试'))
      fsm.readCompressedFile({filePath:'pages/kitchen/models/kitchen-kit.glb.br',compressionAlgorithm:'br',
        success:r=>resolve(r.data),fail:e=>reject(new Error('本地厨房模型读取失败：'+e.errMsg))})
    }).catch(e=>{sourceBytes=null;throw e})
  }
  return sourceBytes
}
// 模型模板仅供克隆，几何、材质和游戏状态均由每个页面独立持有。
let template
function prefetchTemplate(){
  if(!template){
    const task=prefetchModel().then(bytes=>new GLTFLoader().parseAsync(bytes.slice(0),''))
    template=task
    task.catch(()=>{if(template===task)template=null})
  }
  return template
}
function clearTemplate(){template=null;sourceBytes=null}
async function loadKitchenAssets(page) {
  const start=Date.now()
  require('./canvas-image.js').prefetchRoom()
  require('./canvas-image.js').prefetch()
  const [gltf]=await Promise.all([prefetchTemplate(),fixed.preload()])
  if(page._disposed)return null
  const kit=createAssetKit(gltf.scene)
  for(const [name,file]of [['cakeCrust','cake-crust.jpg'],['cakeCrumb','cake-crumb.jpg']]){
    try{
      const canvas=await page.getCanvas('#tex-'+(name==='cakeCrust'?'cake-crust':'cake-crumb'))
      if(page._disposed){kit.dispose();return null}
      const image=await loadCanvasImage(canvas,'/pages/kitchen/images/'+file)
      if(page._disposed){kit.dispose();return null}
      canvas.width=canvas.height=256
      canvas.getContext('2d').drawImage(image,0,0,256,256)
      kit[name]=new THREE.CanvasTexture(canvas)
      kit[name].colorSpace=THREE.SRGBColorSpace
      kit[name+'Bump']=kit[name].clone()
      kit[name+'Bump'].colorSpace=THREE.NoColorSpace
      kit.textures.push(kit[name+'Bump'])
      kit[name].generateMipmaps=false
      kit[name].minFilter=THREE.LinearFilter
      kit.textures.push(kit[name])
    }catch(error){console.warn('蛋糕纹理加载失败，使用基础材质',file,error.message)}
  }
  try {
    const canvas=await page.getCanvas('#tex-tool-wood')
    if(page._disposed){kit.dispose();return null}
    const image=await loadCanvasImage(canvas,'/pages/kitchen/images/tool-walnut.jpg')
    if(page._disposed){kit.dispose();return null}
    canvas.width=canvas.height=256
    canvas.getContext('2d').drawImage(image,0,0,256,256)
    kit.toolWood=new THREE.CanvasTexture(canvas)
    kit.toolWood.colorSpace=THREE.SRGBColorSpace
    kit.toolWoodBump=kit.toolWood.clone()
    kit.toolWoodBump.colorSpace=THREE.NoColorSpace
    kit.toolWood.generateMipmaps=false
    kit.toolWood.minFilter=THREE.LinearFilter
    kit.textures.push(kit.toolWood,kit.toolWoodBump)
  } catch(error) {
    console.warn('工具木纹贴图加载失败，使用原有材质',error.message)
  }
  if(page._disposed){kit.dispose();return null}
  page.kitchenAssets=kit;page.modelLoadMs=Date.now()-start
  return kit
}
module.exports={prefetchModel,prefetchTemplate,clearTemplate,loadKitchenAssets,createAssetKit}
