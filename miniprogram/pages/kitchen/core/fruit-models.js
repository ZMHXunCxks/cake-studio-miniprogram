const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { createCookieCrumbs, drawCookieAtlas, cookieYaw, crumbCount } = require('./cookie-crumbs.js')
const { createJamPuddle, JAM_RADIUS } = require('./jam-puddle.js')

function createFruitBump() {
  const size = 64, data = new Uint8Array(size * size * 4)
  for (let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const noise = ((Math.imul(x+11,374761393)^Math.imul(y+7,668265263))>>>0)%21-10
    const grain = Math.round(2*Math.sin(x*.45+y*.24))
    const value = 127+noise+grain
    data.set([value,value,value,255],4*(y*size+x))
  }
  const texture = new THREE.DataTexture(data,size,size,THREE.RGBAFormat)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.colorSpace=THREE.NoColorSpace
  texture.needsUpdate=true
  return texture
}
const fruitBump = createFruitBump()

const FRUIT = {
  strawberry: {
    cell: 0, size: 0.041, depth: 0.008, color: 0xc13b27,
    outline: [[0.285,0.0],[0.315,0.102],[0.293,0.213],[0.231,0.318],[0.122,0.374],[0.0,0.416],[-0.124,0.381],[-0.231,0.318],[-0.299,0.218],[-0.33,0.107],[-0.308,0.0],[-0.271,-0.088],[-0.243,-0.177],[-0.19,-0.262],[-0.122,-0.374],[-0.0,-0.409],[0.1,-0.308],[0.159,-0.218],[0.2,-0.145],[0.242,-0.079]]
  }
}

async function loadFruitAtlas(page) {
  try {
    const canvas = await page.getCanvas('#tex-fruit')
    if (page._disposed) return
    const image = await loadCanvasImage(canvas, '/pages/kitchen/images/fruit-toppings.webp')
    if (page._disposed) return
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    let cookieReady = false
    try {
      cookieReady = await drawCookieAtlas(canvas, context, page)
    } catch (error) {
      console.warn('饼干碎贴图加载失败，使用基础颜色', error.message)
    }
    if (page._disposed) return
    page.fruitAtlas = new THREE.CanvasTexture(canvas)
    page.fruitAtlas.colorSpace = THREE.SRGBColorSpace
    page.fruitAtlas.userData.cookieReady = cookieReady
  } catch (error) {
    console.warn('水果贴图加载失败，使用基础模型', error.message)
  }
}

function fruitMaterial(color, roughness = .48) {
  return new THREE.MeshStandardMaterial({ color, roughness, bumpMap:fruitBump, bumpScale:.00012 })
}

function strawberry(atlas) {
  const group = new THREE.Group()
  const size = .045
  const depth = .013
  const contour = FRUIT.strawberry.outline.map(([x, y]) => new THREE.Vector2(x * size, y * size))
  const positions = [], indices = []
  const rings = 8, count = contour.length
  for (let ring = 0; ring <= rings; ring++) {
    const angle = ring / rings * Math.PI / 2
    for (const point of contour) {
      positions.push(point.x * Math.cos(angle), point.y * Math.cos(angle), -depth * Math.sin(angle))
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count
      const a = ring * count + i, b = ring * count + next
      const c = (ring + 1) * count + i, d = (ring + 1) * count + next
      indices.push(a, c, b, b, c, d)
    }
  }
  const shell = new THREE.BufferGeometry()
  shell.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  shell.setIndex(indices)
  shell.computeVertexNormals()
  group.add(new THREE.Mesh(shell, fruitMaterial(0xc9362e, .43)))

  const face = new THREE.ShapeGeometry(new THREE.Shape(contour))
  const pos = face.attributes.position, uv = face.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (pos.getX(i) / size + .5) / 2, (pos.getY(i) / size + 1.5) / 2)
  }
  group.add(new THREE.Mesh(face, new THREE.MeshStandardMaterial({
    color: atlas ? 0xffffff : 0xf27d69, map: atlas || null, roughness: .52,
    bumpMap:fruitBump,bumpScale:.0001
  })))

  const seedGeometry = new THREE.SphereGeometry(1, 6, 4)
  const seeds = new THREE.InstancedMesh(seedGeometry, fruitMaterial(0xe4c47c, .7), 24)
  const transform = new THREE.Object3D()
  for (let i = 0; i < 24; i++) {
    const t = .27 + (i % 3) * .31
    const point = contour[(i * 7) % count]
    transform.position.set(point.x * Math.cos(t), point.y * Math.cos(t), -depth * Math.sin(t) - .0002)
    transform.scale.set(.00048, .00088, .0004)
    transform.rotation.z = i * 1.7
    transform.updateMatrix()
    seeds.setMatrixAt(i, transform.matrix)
  }
  group.add(seeds)
  return group
}

function mango() {
  const shape = new THREE.Shape()
  const half = .011, radius = .0042
  shape.moveTo(-half + radius, -half)
  shape.lineTo(half - radius, -half)
  shape.quadraticCurveTo(half, -half, half, -half + radius)
  shape.lineTo(half, half - radius)
  shape.quadraticCurveTo(half, half, half - radius, half)
  shape.lineTo(-half + radius, half)
  shape.quadraticCurveTo(-half, half, -half, half - radius)
  shape.lineTo(-half, -half + radius)
  shape.quadraticCurveTo(-half, -half, -half + radius, -half)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: .015, steps: 1, bevelEnabled: true, bevelSize: .002, bevelThickness: .0018, bevelSegments: 4
  })
  geometry.rotateX(-Math.PI / 2)
  const colors = []
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const shade = .92 + .08 * (position.getY(i) / .016)
    const color = new THREE.Color(0xffc142).multiplyScalar(shade)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, bumpMap:fruitBump, bumpScale:.00016 }))
}

function blueberry() {
  const group = new THREE.Group()
  const geometry = new THREE.SphereGeometry(.013, 24, 16)
  const position = geometry.attributes.position
  const colors = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const angle = Math.atan2(z, x)
    if (y > .008) position.setY(i, y - .003 * Math.pow((y - .008) / .005, 2))
    const bloom = .22 + .12 * Math.sin(angle * 3 + y * 170)
    const color = new THREE.Color(0x384b70).lerp(new THREE.Color(0x9caac4), bloom)
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 })))
  const crown = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5
    const radius = i % 2 ? .0018 : .004
    if (i) crown.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
    else crown.moveTo(radius, 0)
  }
  crown.closePath()
  const calyx = new THREE.Mesh(new THREE.ShapeGeometry(crown), fruitMaterial(0x35405b, .9))
  calyx.rotation.x = -Math.PI / 2
  calyx.position.y = .0105
  group.add(calyx)
  return group
}

function chocolate() {
  // One pinch is a single draw call containing curled, thin knife shavings.
  const positions=[],colors=[],indices=[]
  const palette=[0x573325,0x704433,0x875840,0x98684c].map(hex=>new THREE.Color(hex))
  for(let i=0;i<18;i++){
    const angle=i*2.39996,reach=.0125*Math.sqrt(i/18)
    const cx=Math.cos(angle)*reach,cz=Math.sin(angle)*reach,yaw=i*1.17
    const length=.0042+.0022*(.5+.5*Math.sin(i*1.71))
    const width=.0012+.0008*(.5+.5*Math.cos(i*2.17))
    const tint=palette[i%palette.length],top=[]
    for(let step=0;step<=4;step++){
      const t=step/4,along=(t-.5)*length
      const taper=.22+.78*Math.pow(Math.sin(Math.PI*t),.55)
      const curl=.0017*Math.sin(Math.PI*t)+.00035*Math.sin(t*Math.PI*2+i*.7)
      for(const side of [-1,1]){
        const across=side*width*.5*taper
        const arch=.00042*(1-Math.pow(across/(width*.5),2))
        const x=cx+along*Math.cos(yaw)-across*Math.sin(yaw)
        const z=cz+along*Math.sin(yaw)+across*Math.cos(yaw)
        top.push([x,.0003+curl+arch,z])
      }
    }
    const topBase=positions.length/3,bottomBase=topBase+top.length
    for(const point of top.concat(top.map(([x,y,z])=>[x,y-.00045,z]))) {
      positions.push(...point);colors.push(tint.r,tint.g,tint.b)
    }
    for(let step=0;step<4;step++){
      const a=topBase+step*2,b=a+2
      indices.push(a,b,a+1,a+1,b,b+1)
      const c=bottomBase+step*2,d=c+2
      indices.push(c,c+1,d,c+1,d+1,d)
      const left=topBase+step*2,leftNext=left+2,leftBottom=bottomBase+step*2,leftNextBottom=leftBottom+2
      const right=left+1,rightNext=leftNext+1,rightBottom=leftBottom+1,rightNextBottom=leftNextBottom+1
      indices.push(left,leftBottom,leftNext,leftNext,leftBottom,leftNextBottom)
      indices.push(right,rightNext,rightBottom,rightNext,rightNextBottom,rightBottom)
    }
    indices.push(topBase,bottomBase,topBase+1,topBase+1,bottomBase,bottomBase+1)
    const end=topBase+8,endBottom=bottomBase+8
    indices.push(end,end+1,endBottom,end+1,endBottom+1,endBottom)
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:0,side:THREE.DoubleSide}))
}

function fruitSlice(type) {
  const kiwi = type === 'kiwi'
  const group = new THREE.Group()
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(.017, .017, .006, 28), fruitMaterial(kiwi ? 0x7c9141 : 0xe8cf80, .72))
  group.add(outer)
  const face = new THREE.Mesh(new THREE.CircleGeometry(.0157, 28), fruitMaterial(kiwi ? 0xa7c958 : 0xffe8b0, .52))
  face.rotation.x = -Math.PI / 2
  face.position.y = .0031
  group.add(face)
  const core = new THREE.Mesh(new THREE.CircleGeometry(kiwi ? .0045 : .0038, 16), fruitMaterial(kiwi ? 0xe9e5af : 0xe1bd82))
  core.rotation.x = -Math.PI / 2
  core.position.y = .0032
  group.add(core)
  const count = kiwi ? 20 : 6
  const seeds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 5, 3), fruitMaterial(kiwi ? 0x433928 : 0x947250), count)
  const transform = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    const angle = i / count * Math.PI * 2
    const radius = kiwi ? .0085 : .0025
    transform.position.set(Math.cos(angle) * radius, .0034, Math.sin(angle) * radius)
    transform.scale.set(kiwi ? .0005 : .00035, .00018, kiwi ? .001 : .0006)
    transform.rotation.y = -angle
    transform.updateMatrix()
    seeds.setMatrixAt(i, transform.matrix)
  }
  group.add(seeds)
  return group
}

function softChunk(type) {
  if(type==='pudding'){
    const group=new THREE.Group()
    const profile=[
      new THREE.Vector2(0,0),new THREE.Vector2(.009,0),new THREE.Vector2(.011,.0015),
      new THREE.Vector2(.012,.004),new THREE.Vector2(.012,.012),
      new THREE.Vector2(.011,.0145),new THREE.Vector2(.0098,.016),new THREE.Vector2(0,.016)
    ]
    const custard=new THREE.Mesh(new THREE.LatheGeometry(profile,40),new THREE.MeshStandardMaterial({
      color:0xf4d58e,roughness:.36,metalness:0,bumpMap:fruitBump,bumpScale:.00008
    }))
    group.add(custard)
    const glaze=new THREE.Mesh(new THREE.CircleGeometry(.009,32),new THREE.MeshStandardMaterial({
      color:0xb96b2c,roughness:.32,metalness:0,bumpMap:fruitBump,bumpScale:.00004
    }))
    glaze.rotation.x=-Math.PI/2
    glaze.position.y=.0161
    group.add(glaze)
    return group
  }
  const model = mango()
  model.geometry.deleteAttribute('color')
  model.material.vertexColors = false
  model.material.color.set(type === 'peach' ? 0xffd4ad : type === 'pudding' ? 0xf8d68d : 0xffde76)
  model.material.roughness = type === 'pudding' ? .28 : .55
  if (type === 'peach') {
    const group = new THREE.Group()
    group.add(model)
    const skin = new THREE.Mesh(new THREE.BoxGeometry(.0012, .014, .018), fruitMaterial(0xed8e89, .8))
    skin.position.set(-.0118, .007, 0)
    group.add(skin)
    return group
  }
  if (type === 'pineapple') {
    const group = new THREE.Group()
    group.add(model)
    for (let i = -2; i <= 2; i++) {
      const z = i * .0025
      const points = []
      for (let step = 0; step <= 6; step++) {
        const t = step / 6
        points.push(new THREE.Vector3(-.008 + t * .016, .0169, z + (i % 2 ? -.0002 : .0002) * Math.sin(t * Math.PI)))
      }
      const curve = new THREE.CatmullRomCurve3(points)
      const fiber = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, .00032, 5, false), fruitMaterial(i % 2 ? 0xc98c2f : 0xe7b94b, .72))
      group.add(fiber)
    }
    return group
  }
  return model
}

// 六种新增夹心各用独立几何；成撮的细料用实例网格，避免每粒增加绘制调用。
function recipeIngredient(type) {
  const group = new THREE.Group()
  group.name = 'r25-' + type
  const transform = new THREE.Object3D()
  const scatter = (geometry, color, count, place, roughness = .65) => {
    const mesh = new THREE.InstancedMesh(geometry, fruitMaterial(color, roughness), count)
    for (let i=0;i<count;i++) {
      transform.position.set(0,0,0);transform.rotation.set(0,0,0);transform.scale.set(1,1,1)
      place(transform,i);transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix)
    }
    group.add(mesh)
    return mesh
  }
  if (type === 'oreo') {
    const crumb = new THREE.IcosahedronGeometry(1,0)
    const place = (o,i,layer) => {
      const j=Math.floor(i/2),a=j*2.4,r=.007*Math.sqrt(j/5)
      o.position.set(Math.cos(a)*r,.0015+(i%2)*.0035,Math.sin(a)*r)
      o.rotation.y=j*1.3;o.scale.set(.0045,.0015,.0035)
      if(layer){o.position.y=.0032;o.scale.y=.0007}
    }
    scatter(crumb,0x241c1a,10,(o,i)=>place(o,i,false),.88)
    scatter(crumb,0xfff3df,5,(o,i)=>place(o,i*2,true),.72)
  } else if (type === 'marshmallow') {
    const profile=[[0,0],[.0032,0],[.004,.0008],[.004,.008],[.0032,.0088],[0,.0088]]
      .map(p=>new THREE.Vector2(...p))
    const shape=new THREE.LatheGeometry(profile,20)
    for (const [color,offset] of [[0xfff5e4,0],[0xf3c1ce,1]]) scatter(shape,color,2,(o,i)=>{
      const a=(i*2+offset)*Math.PI/2;o.position.set(Math.cos(a)*.006,0,Math.sin(a)*.006)
      o.rotation.set(.10*(i?1:-1),a,.12*(offset?1:-1))
    },.88)
  } else if (type === 'coconut') {
    scatter(new THREE.BoxGeometry(.00075,.00055,.0045),0xf4e5c6,55,(o,i)=>{
      const a=i*2.39996,r=.010*Math.sqrt(i/55)
      o.position.set(Math.cos(a)*r,.0007+(i%4)*.0006,Math.sin(a)*r)
      o.rotation.set((i%3)*.17,i*1.7,(i%5)*.08);o.scale.z=.65+(i%4)*.2
    },.92)
  } else if (type === 'matcha') {
    const shape=new THREE.ConeGeometry(.011,.0045,40,6),pos=shape.attributes.position,colors=[]
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),a=Math.atan2(z,x)
      const noise=1+.045*Math.sin(a*7+y*2200)+.025*Math.cos(a*11)
      pos.setXYZ(i,x*noise,y,z*noise*.93)
      const tint=new THREE.Color(0x728b3d).multiplyScalar(.88+.12*Math.sin(x*8300+z*5600));colors.push(tint.r,tint.g,tint.b)
    }
    shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));shape.computeVertexNormals()
    const powder=fruitMaterial(0xffffff,1);powder.vertexColors=true;powder.bumpScale=.0002
    const mound=new THREE.Mesh(shape,powder);mound.position.y=.00225;group.add(mound)
    scatter(new THREE.IcosahedronGeometry(.00018,0),0x7e9548,180,(o,i)=>{
      const a=i*2.39996,r=.0105*Math.sqrt(((i*73)%181)/181)
      o.position.set(Math.cos(a)*r,.0002+.0045*(1-r/.011),Math.sin(a)*r*.93)
      o.rotation.set(i*.3,i*.7,i*.9)
    },1)
  } else if (type === 'cranberry') {
    const shape=new THREE.SphereGeometry(1,20,14),a=shape.attributes.position
    for(let i=0;i<a.count;i++){
      const x=a.getX(i),y=a.getY(i),z=a.getZ(i),angle=Math.atan2(z,x)
      const wrinkle=1+.10*Math.sin(angle*9+y*13)+.045*Math.cos(y*22-angle*3)
      a.setXYZ(i,x*wrinkle,y*(1-.1*Math.sin(angle*5)),z*wrinkle)
    }
    shape.computeVertexNormals()
    scatter(shape,0x64202f,5,(o,i)=>{
      const a=i*2.4,r=.0065*Math.sqrt(i/5)
      o.position.set(Math.cos(a)*r,.0021,Math.sin(a)*r);o.scale.set(.0038,.0018,.0025);o.rotation.y=i*1.4
    },.58)
  } else if (type === 'cheese') {
    const shape=new THREE.Shape(),h=.0045,r=.0015
    shape.moveTo(-h+r,-h);shape.lineTo(h-r,-h);shape.quadraticCurveTo(h,-h,h,-h+r)
    shape.lineTo(h,h-r);shape.quadraticCurveTo(h,h,h-r,h);shape.lineTo(-h+r,h)
    shape.quadraticCurveTo(-h,h,-h,h-r);shape.lineTo(-h,-h+r);shape.quadraticCurveTo(-h,-h,-h+r,-h)
    const cube=new THREE.ExtrudeGeometry(shape,{depth:.006,steps:1,bevelEnabled:true,bevelSize:.0007,bevelThickness:.0007,bevelSegments:3})
    cube.rotateX(-Math.PI/2)
    scatter(cube,0xffdf93,3,(o,i)=>{
      const a=i*Math.PI*2/3;o.position.set(Math.cos(a)*.0055,.0007,Math.sin(a)*.0055);o.rotation.y=a+.3
    },.32)
  }
  return group
}

function createFruitModel(type, atlas, filling = false) {
  const group = new THREE.Group()
  let model
  if (type === 'strawberry') {
    model = strawberry(atlas)
    model.rotation.x = filling ? -1.30 : -1.12
  } else if (type === 'mango') {
    model = mango()
    model.rotation.y = .32
  } else if (type === 'blueberry') {
    model = blueberry()
  } else if (type === 'chocolate') {
    model = chocolate()
  } else if (type === 'jam') {
    model = createJamPuddle()
    const scale=filling ? .73 : 1
    model.scale.setScalar(scale)
    model.position.y=.0012-scale*.00155
    group.add(model)
    Object.assign(group.userData,{type,radius:JAM_RADIUS*scale,minGap:.008})
    return group
  } else if (type === 'kiwi' || type === 'banana') {
    model = fruitSlice(type)
  } else if (['peach', 'pineapple', 'pudding'].includes(type)) {
    model = softChunk(type)
  } else if (type === 'cookie') {
    model = createCookieCrumbs(atlas)
    group.userData.crumbCount = crumbCount
  } else if (['oreo', 'marshmallow', 'coconut', 'matcha', 'cranberry', 'cheese'].includes(type)) {
    model = recipeIngredient(type)
  } else {
    return group
  }
  model.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(model)
  model.position.y -= bounds.min.y
  if (filling) {
    const scale = Math.min(.73, .012 / (bounds.max.y - bounds.min.y))
    model.scale.multiplyScalar(scale)
    model.position.multiplyScalar(scale)
  }
  // 新的细料不能沿用水果块下沉 1.2mm 的视觉补偿，否则椰丝会埋进奶油。
  if (['oreo', 'marshmallow', 'coconut', 'matcha', 'cranberry', 'cheese'].includes(type)) model.position.y += .0012
  group.add(model)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(filling ? .008 : .012, 20),
    new THREE.MeshBasicMaterial({ color: 0x65503d, transparent: true, opacity: .1, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = .0002
  group.add(shadow)
  group.userData.contactShadow = shadow
  group.userData.type = type
  group.userData.radius = type === 'jam' ? JAM_RADIUS * (filling ? .73 : 1) : (filling ? .013 : .019)
  group.userData.minGap = type === 'jam' ? .008 : .023
  group.rotation.y = type === 'cookie' ? cookieYaw : (Math.random() - .5) * 1.3
  return group
}

module.exports = { createFruitModel, loadFruitAtlas }
