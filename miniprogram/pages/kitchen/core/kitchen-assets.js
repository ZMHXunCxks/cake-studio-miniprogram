const THREE = require('../libs/three.js')
const { GLTFLoader } = require('../libs/gltf-loader.js')
const { disposeScene } = require('./dispose-scene.js')
const { contactShadows } = require('./render-style.js')
const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { cakeGeometry, cakeSliceGeometry } = require('./cake-geometry.js')

function texture(sample, size = 128) {
  const bytes = new Uint8Array(size * size * 4)
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) bytes.set(sample(x,y),4*(y*size+x))
  const t = new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat)
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true
  return t
}
function createAssetKit(scene) {
  const wood=texture((x,y)=>{const grain=5*Math.sin(y*.38+Math.sin(x*.07)*1.5)+2*Math.sin(y*2.7+x*.09),fleck=1.4*Math.sin(x*.31+y*.17);return [139+grain+fleck,84+grain*.72+fleck,49+grain*.48,255]})
  const cloth=texture((x,y)=>{const thread=1.1*Math.sin(x*Math.PI/2)+1.1*Math.sin(y*Math.PI/2);return [232+thread,222+thread,203+thread,255]})
  const crumb=texture((x,y)=>{const h=((Math.imul(x+17,73856093)^Math.imul(y+7,19349663))>>>0)%1000;const v=h<90?155+h/8:235+h/70;return [v,v*.985,v*.96,255]})
  const woodBump=wood.clone(),clothBump=cloth.clone(),crumbBump=crumb.clone()
  for(const map of [woodBump,clothBump,crumbBump])map.colorSpace=THREE.NoColorSpace
  const staticGroups=new Set(['bowl_a','bowl_b','milk_shell','oil_shell','flour_shell','shelf','table','cloth','cabinet','cake_slice','scale','spatula','serrated','whisk','fold_spatula','turntable_model','pan_model','whole_sponge','egg_tray','art_frame'])
  const kit={scene,textures:[wood,woodBump,cloth,clothBump,crumb,crumbBump],create(name){
    const source=scene.getObjectByName(name)
    if(!source)throw new Error('模型缺少部件：'+name)
    const root=source.clone(true)
    // Keep the cream cloth as a central cutting runner, exposing the walnut tabletop around it.
    if(name==='cloth')root.scale.set(.50,1,.78)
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
      if(mat.name==='ivory_glaze'){mat.color.setHex(0xfff0d8);mat.metalness=0;mat.roughness=.30}
      if(mat.name==='sage_enamel'){mat.color.setHex(0xf2e3c8);mat.metalness=0;mat.roughness=.34}
      if(mat.name==='sage_wood'){mat.color.setHex(0x8b5737);mat.metalness=0;mat.roughness=.62;mat.bumpMap=woodBump;mat.bumpScale=.00022}
      if(mat.name==='painted_ivory'){mat.color.setHex(0xe7d7bb);mat.metalness=0;mat.roughness=.68}
      if(mat.name==='cake_surface'){mat.roughness=.82;mat.metalness=0}
      if(/oak/.test(mat.name)){mat.map=wood;mat.color.setHex(mat.name==='oak_edge'?0xcab59b:0xffffff);mat.bumpMap=woodBump;mat.bumpScale=.0007}
      if(mat.name==='ivory_linen'){
        mat.map=cloth;mat.bumpMap=clothBump;mat.bumpScale=.00018;mat.side=THREE.DoubleSide
        if(name==='cloth'){mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-1}
      }
      if(mat.name==='cake_surface'){mat.map=crumb;mat.bumpMap=crumbBump;mat.bumpScale=.00045}
      if(mat.transparent){mat.depthWrite=false;mat.side=THREE.DoubleSide}
      if(/linen|sage_wood|leaf_|painted_ivory/.test(mat.name))mat.side=THREE.DoubleSide
      if(/tool_steel|brushed_metal|warm_copper/.test(mat.name)){mat.metalness=.30;mat.roughness=.34}
      if(mat.name==='oven_glow'||mat.name==='oven_lamp'){o.material=new THREE.MeshBasicMaterial({color:mat.color});mat.dispose()}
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
    ctx.scene.add(this.create('table'),this.create('cloth'))
    const shelf=this.create('shelf');shelf.position.set(0,1.35,-1.3);ctx.scene.add(shelf)
    for(const [b,name]of[[ctx.bowlA,'bowl_a'],[ctx.bowlB,'bowl_b']]){remove(b.group.children[0]);b.group.add(this.create(name))}
    for(const name of ['flour','milk','oil']){const group=ctx.ingredients.items[name];remove(group.children[0]);group.add(this.create(name+'_shell'))}
    const eggs=ctx.ingredients.items.eggs;for(const child of eggs.children.slice())if(!ctx.ingredients.eggMeshes.includes(child))remove(child);eggs.add(this.create('egg_tray'))
    for(const egg of ctx.ingredients.eggMeshes){egg.material.roughness=.86;egg.material.bumpMap=crumb;egg.material.bumpScale=.00006}
    const replaceChildren=(target,name)=>{for(const child of target.children.slice())remove(child);const root=this.create(name);for(const child of root.children.slice())target.add(child);target.userData.assetModel=name}
    for(const [target,name]of[[ctx.oven.group,'oven'],[ctx.scale,'scale'],[ctx.whisk,'whisk'],[ctx.bag,'piping_bag'],[ctx.nozzle,'nozzle'],[ctx.spatula,'spatula'],[ctx.serrated,'serrated']]){
      if(target.isMesh)continue
      replaceChildren(target,name)
    }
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
    for(let j=0;j<8;j++){
      const angle=j*Math.PI/8
      const points=[]
      for(let i=0;i<=24;i++){
        const t=i*Math.PI*2/24
        points.push(new THREE.Vector3(.027*Math.sin(t)*Math.cos(angle),.029+.032*Math.cos(t),.027*Math.sin(t)*Math.sin(angle)))
      }
      ctx.whisk.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.00105,5,false),steel))
    }
    ctx.whisk.userData.assetModel='whisk'
    // The existing nozzle reference is a Mesh. Replace its geometry without replacing identity.
    const nozzleRoot=this.create('nozzle'),nozzleMesh=nozzleRoot.getObjectByProperty('isMesh',true)
    ctx.nozzle.geometry.dispose();ctx.nozzle.geometry=nozzleMesh.geometry;ctx.nozzle.material=nozzleMesh.material;ctx.nozzle.userData.assetModel='nozzle'
    // Production rotates the nozzle Mesh around Z; keep its native axial geometry.
    const fold=new THREE.Group()
    fold.visible=false
    fold.name='fold-tool'
    const foldGrip=new THREE.Mesh(new THREE.CylinderGeometry(.008,.011,.078,16),wood)
    foldGrip.position.y=.112
    fold.add(foldGrip)
    const silicone=new THREE.MeshStandardMaterial({color:0xfff0d7,roughness:.68})
    const neck=new THREE.Mesh(new THREE.CylinderGeometry(.008,.009,.026,12),silicone)
    neck.position.y=.064
    fold.add(neck)
    const bladeOutline=new THREE.Shape()
    bladeOutline.moveTo(-.019,.008)
    bladeOutline.quadraticCurveTo(-.028,.010,-.025,.025)
    bladeOutline.lineTo(-.017,.059)
    bladeOutline.quadraticCurveTo(-.014,.070,-.008,.073)
    bladeOutline.lineTo(.008,.073)
    bladeOutline.quadraticCurveTo(.014,.070,.017,.059)
    bladeOutline.lineTo(.025,.025)
    bladeOutline.quadraticCurveTo(.028,.010,.019,.008)
    bladeOutline.closePath()
    const blade=new THREE.Mesh(new THREE.ExtrudeGeometry(bladeOutline,{depth:.007,bevelEnabled:true,bevelThickness:.002,bevelSize:.002,bevelSegments:2,steps:1}),silicone)
    blade.position.z=-.0035
    fold.add(blade)
    ctx.whisk.add(fold)
    for(const child of ctx.whisk.children)if(child!==fold)child.userData.whiskOnly=true
    ctx.oven.glowMat=ctx.oven.group.getObjectByName('oven_inner_glow').material
    ctx.oven.lampMat=ctx.oven.group.getObjectByName('status_lamp').material
    for(const child of ctx.turntable.children.slice())if(child!==ctx.cake)remove(child)
    const turn=this.create('turntable_model');turn.position.y=.9;ctx.turntable.add(turn)
    const pan=this.create('pan_model').getObjectByProperty('isMesh',true)
    ctx.pan.geometry.dispose();ctx.pan.geometry=pan.geometry;ctx.pan.geometry.translate(0,-.0725,0);ctx.pan.material=pan.material
    const sponge=this.create('whole_sponge').getObjectByProperty('isMesh',true)
    ctx.sponge.geometry.dispose();ctx.sponge.geometry=cakeGeometry(THREE,.14,true)
    const layer=this.create('cake_slice').getObjectByProperty('isMesh',true)
    const old=ctx.spongeMat
    layer.material.color.copy(old.color);ctx.spongeMat=layer.material
    const cutSurface=layer.material.clone();cutSurface.color.setHex(0xffe3a7)
    for(const [index,s] of ctx.slices.entries()){
      s.geometry.dispose();s.geometry=cakeSliceGeometry(THREE,ctx.SLICE_H,index===2)
      s.material=[ctx.spongeMat,cutSurface];s.userData.assetModel='cake_slice'
    }
    ctx.sponge.material=ctx.spongeMat.clone()
    ctx.sponge.material.vertexColors=false
    ctx.sponge.material.needsUpdate=true
    const remainderCut=cutSurface.clone()
    remainderCut.vertexColors=false
    remainderCut.needsUpdate=true
    ctx.remainder.geometry.dispose()
    ctx.remainder.geometry=cakeSliceGeometry(THREE,ctx.SLICE_H*2)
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
  },dispose(){disposeScene(scene);for(const t of this.textures)t.dispose()}}
  return kit
}
async function loadKitchenAssets(page) {
  const start=Date.now()
  const buffer=await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({filePath:'/pages/kitchen/models/kitchen-kit.glb',success:r=>resolve(r.data),fail:e=>reject(new Error('本地厨房模型读取失败：'+e.errMsg))}))
  const gltf=await new GLTFLoader().parseAsync(new Uint8Array(new Uint8Array(buffer)).buffer,'')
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
module.exports={loadKitchenAssets,createAssetKit}
