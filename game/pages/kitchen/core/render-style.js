const T = require('../libs/three.js')

function configureRenderer(renderer) {
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.06
  renderer.shadowMap.enabled = false
}

function lightKitchen(scene) {
  // 环境光压一档，让主光形成明暗层次；地面反射色偏暖，避免物体底部发灰。
  scene.add(new T.HemisphereLight(0xfff4df, 0x6b4630, 0.88))
  // 主光：左上方窗光（暖）
  const key = new T.DirectionalLight(0xffe6c5, 2.15)
  key.name = 'window-key-light'
  key.position.set(-2.2, 2.30, .4)
  key.target.position.set(0, .82, -.13)
  scene.add(key, key.target)
  // 补光：右前方偏冷，压住橙色墙面带来的整体偏暖
  const fill = new T.DirectionalLight(0xd9e6ff, 0.42)
  fill.name = 'fill-light'
  fill.position.set(2.6, 1.55, 1.9)
  scene.add(fill)
  // 轮廓光：后上方，把台面物件从背景里拉出来
  const rim = new T.DirectionalLight(0xffd9a8, 0.32)
  rim.name = 'rim-light'
  rim.position.set(.8, 2.45, -2.3)
  scene.add(rim)
}

// Two batched receivers, no shadow render passes. Contact follows production nodes.
function contactShadows(ctx) {
  const size = 48, pixels = new Uint8Array(size * size * 4)
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1)
    const a=Math.pow(Math.max(0,1-r),1.7)
    pixels.set([255,255,255,Math.round(a*255)],4*(y*size+x))
  }
  const map=new T.DataTexture(pixels,size,size,T.RGBAFormat);map.needsUpdate=true
  const material=new T.MeshBasicMaterial({color:0x4b5348,map,transparent:true,depthWrite:false,vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1})
  const specs=[
    [ctx.bowlA.group,.145,.13,'scale'],[ctx.bowlB.group,.15,.14,'counter'],
    [ctx.scale,.18,.15,'counter'],[ctx.oven.group,.26,.20,'counter'],
    [ctx.bag,.14,.055,'counter'],[ctx.nozzle,.027,.018,'counter'],
    [ctx.spatula,.045,.16,'counter'],[ctx.serrated,.045,.23,'counter'],
    [ctx.whisk,.04,.08,'counter'],[ctx.turntable,.25,.23,'counter'],
    ...ctx.slices.map(s=>[s,.19,.17,'slice']),
    ...Object.values(ctx.ingredients.items).map(s=>[s,.06,.055,'shelf'])
  ]
  const geometry=new T.BufferGeometry(),positions=new Float32Array(specs.length*12),colors=new Float32Array(specs.length*16),uv=[],indices=[]
  specs.forEach((s,i)=>{uv.push(0,0,1,0,1,1,0,1);const b=i*4;indices.push(b,b+1,b+2,b,b+2,b+3)})
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));geometry.setAttribute('color',new T.BufferAttribute(colors,4));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices)
  const mesh=new T.Mesh(geometry,material);mesh.name='batched-contact-shadows';mesh.frustumCulled=false;mesh.renderOrder=1;ctx.scene.add(mesh)
  const point=new T.Vector3(),corners=[[-1,-1],[1,-1],[1,1],[-1,1]]
  // 仅静态建筑使用紧包围盒。大平面原有包围球会跨过相机，导致背后的墙板也提交绘制。
  const fixed=[],frustum=new T.Frustum(),vp=new T.Matrix4(),last=new T.Matrix4()
  ctx.scene.updateMatrixWorld(true)
  ctx.scene.traverse(o=>{
    if(!o.isMesh || o.isInstancedMesh || !/^(shelves|door|window|floor|ceiling.*|back-wall-shelf.*|drawer_face|counter-front-roundover|side_stretcher|sun-on-floor|sun-on-counter)$/.test(o.name))return
    o.updateMatrix()
    o.matrixAutoUpdate=false
    fixed.push([o,new T.Box3().setFromObject(o),o.layers.mask])
  })
  // 根场景固定，动态节点仍由 three.js 更新自己的变换。
  ctx.scene.matrixAutoUpdate=false
  let fridgeShadow
  ctx.scene.onBeforeRender=function(renderer,scene,camera){
    if(camera){
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      if(!last.equals(vp)){
        last.copy(vp);frustum.setFromProjectionMatrix(vp)
        for(const [o,box,mask] of fixed)o.layers.mask=frustum.intersectsBox(box)?mask:0
      }
    }
  }
  function update(){
    let dirty=false
    specs.forEach(([node,rx,rz,receiver],i)=>{
      if (node.parent === ctx.scene) point.copy(node.position)
      else node.getWorldPosition(point)
      let visible=true;for(let p=node;p;p=p.parent)if(!p.visible)visible=false
      let y=.903,alt=point.y-.9
      if(receiver==='scale'){y=.9324;alt=point.y-.932}
      if(receiver==='shelf'&&point.z<-.95){y=1.932;alt=point.y-1.93}
      if(receiver==='slice'&&node.parent!==ctx.scene)visible=false
      if(receiver==='counter'&&node===ctx.turntable&&!ctx.cake.visible)visible=false
      if(Math.abs(point.x)>1.19||point.z>.59)visible=false
      const opacity=visible?.48*Math.max(0,1-Math.max(0,alt)*2):0
      const k=i*12
      if(positions[k]===Math.fround(point.x-rx)&&positions[k+1]===Math.fround(y)&&positions[k+2]===Math.fround(point.z-rz)&&colors[i*16+3]===Math.fround(opacity))return
      dirty=true
      for(let j=0;j<4;j++){
        const n=k+j*3,c=i*16+j*4
        positions[n]=point.x+corners[j][0]*rx;positions[n+1]=y;positions[n+2]=point.z+corners[j][1]*rz
        colors[c]=colors[c+1]=colors[c+2]=1;colors[c+3]=opacity
      }
    })
    if(!dirty)return
    geometry.attributes.position.needsUpdate=true;geometry.attributes.color.needsUpdate=true
  }
  // A single broad stationary floor contact under the table.
  const floor=new T.Mesh(new T.PlaneGeometry(2.52,1.36),material.clone())
  floor.material.vertexColors=false;floor.material.opacity=.25;floor.name='table-floor-contact';floor.rotation.x=-Math.PI/2;floor.position.set(0,.004,-0.08);ctx.scene.add(floor)
  fridgeShadow=new T.Mesh(new T.PlaneGeometry(.70,.64),floor.material);fridgeShadow.name='fridge-floor-contact';fridgeShadow.rotation.x=-Math.PI/2;fridgeShadow.position.set(2.335,.004,-1.243);ctx.scene.add(fridgeShadow)
  // 仅装饰发生变化时同步，避免每帧递归搜索整个场景。
  fridgeShadow.visible=false
  return {update, setCabinet(on){fridgeShadow.visible=on}}
}
module.exports={configureRenderer,lightKitchen,contactShadows}
