const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')
const { loadCanvasImage } = require('./canvas-image.js')

const BREAD_CABINET_SPEC = Object.freeze({
  wallX: 2.6, width: 1.20, depth: 0.30, height: 0.62,
  bottomY: 1.02, centerZ: -0.10, sideThickness: 0.04,
  shelfThickness: 0.018, backThickness: 0.008, corniceHeight: 0.02
})

const BREAD_TEXTURES = {
  kind:'bread', closed:false,
  canvas(){return wx.createOffscreenCanvas({type:'2d',width:1024,height:1024})},
  files:[['atlas','mat-bread-r7.webp',true],['normal','mat-bread-r7-normal.webp',false],
    ['surface','mat-bread-r7-surface.webp',false],['linenAtlas','mat-bread-atlas.webp',true],
    ['linenNormal','mat-bread-normal.webp',false],['linenSurface','mat-bread-surface.webp',false]],
  warning:'面包柜材质加载失败，保留灰模'
}

function loadBreadCabinetMaterials(page, THREE) {
  return loadCabinetMaterials(page,THREE,BREAD_TEXTURES,loadCanvasImage)
}

// 仅供两柜内部使用；保持各自缓存键、请求顺序与资源所有权。
async function loadCabinetMaterials(page, THREE, config, readImage) {
  if(config.closed && page._disposed)return null
  const cache='_'+config.kind+'CabinetMaterials',status='_'+config.kind+'CabinetTextureStatus'
  const errorKey='_'+config.kind+'CabinetTextureError'
  if(page[cache] && !page[cache].disposed)return page[cache]
  const owned=[],released=new WeakSet()
  function markReleased(){released.add(this)}
  const release=t=>{if(!released.has(t))t.dispose()}
  page[status]='loading'
  try {
    const canvas=config.canvas(),textures={}
    for(const [key,file,color] of config.files) {
      const image=await readImage(canvas.createImage?canvas:page.canvas,'/pages/kitchen/images/'+file)
      if(page._disposed){owned.forEach(release);return null}
      canvas.width=image.width;canvas.height=image.height
      const context=canvas.getContext('2d')
      context.drawImage(image,0,0)
      const pixels=context.getImageData(0,0,image.width,image.height).data
      const texture=new THREE.DataTexture(new Uint8Array(pixels),image.width,image.height,THREE.RGBAFormat)
      texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace
      texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter
      texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true
      texture.addEventListener('dispose',markReleased)
      textures[key]=texture;owned.push(texture)
    }
    const woodMap=page.scene.getObjectByName('back-wall-shelf').material.map
    if(!woodMap)throw new Error('已有木纹尚未加载')
    const resources={...textures,woodMap,disposed:false,dispose(){
      if(this.disposed)return
      owned.forEach(release);this.disposed=true
    }}
    page[cache]=resources;page[status]='ready'
    return resources
  } catch(error) {
    owned.forEach(release);page[status]='fallback';page[errorKey]=error.message
    console.warn(config.warning,error.message)
    return null
  }
}

function addMesh(THREE,cabinet,geometry,material,name) {
  const mesh=new THREE.Mesh(geometry,material)
  mesh.name=name;mesh.userData.interactive=false;cabinet.add(mesh)
  return mesh
}

function addMerged(THREE,cabinet,parts,material,name) {
  const mesh=addMesh(THREE,cabinet,mergeGeometries(parts),material,name)
  parts.forEach(g=>g.dispose())
  return mesh
}

function shelfAnchor(THREE,cabinet,name,y) {
  const shelf=new THREE.Object3D()
  shelf.name=name;shelf.position.y=y;shelf.userData.interactive=false;cabinet.add(shelf)
  return shelf
}

function frameMaterial(THREE,woodMap,textured=true) {
  return textured?new THREE.MeshStandardMaterial({name:'warm_oak',color:0xffffff,
    map:woodMap,roughness:.55,metalness:0,vertexColors:true,envMapIntensity:.35}):
    new THREE.MeshStandardMaterial({name:'bread_cabinet_gray',color:0x888888,roughness:1,metalness:0,envMapIntensity:0})
}

function foodMaterial(THREE,name,map,normal,surface,vertexColors=false) {
  return new THREE.MeshStandardMaterial({name,color:0xffffff,map,normalMap:normal,
    normalScale:new THREE.Vector2(.6,.6),roughness:.72,roughnessMap:surface,aoMap:surface,
    metalness:0,envMapIntensity:.35,vertexColors})
}

function contactMaterial(THREE,name) {
  return new THREE.ShaderMaterial({name,transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v; void main(){float a=.14*(1.-smoothstep(.25,1.,length((v-.5)*2.)));gl_FragColor=vec4(.10,.05,.02,a);}'})
}

function addGlow(THREE,cabinet,spec,innerWidth,shelves,backThickness,name,materialName,anchorPrefix) {
  const parts=[]
  for(let i=0;i<3;i++) {
    const y=shelves[i].position.y+.176-.012
    const g=new THREE.PlaneGeometry(innerWidth-.02,.006)
    g.translate(0,y,-spec.depth/2+backThickness+.0005);parts.push(plainGeometry(g))
    if(anchorPrefix) {
      const anchor=new THREE.Object3D();anchor.name=anchorPrefix+i
      anchor.position.set(0,y,-spec.depth/2+backThickness+.0005)
      anchor.userData={interactive:false,color:'#FFD9A0',intensity:.6,width:innerWidth-.02}
      cabinet.add(anchor)
    }
  }
  const material=new THREE.MeshBasicMaterial({name:materialName,color:0xffd9a0,transparent:true,
    opacity:.6,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false})
  return addMerged(THREE,cabinet,parts,material,name)
}

function plainGeometry(geometry) {
  if (!geometry.index) return geometry
  const plain = geometry.toNonIndexed()
  geometry.dispose()
  return plain
}

// 新图集是4列2行；前三款由旧四格的法棍/圆包/牛角对应到第一行前三格。
const BREAD_TILES = Object.freeze({
  baguette: [0, 11,14,126,125], round: [1, 9,16,121,121],
  croissant: [2, 6,25,125,119], toast: [3, 7,19,117,123],
  bagel: [4, 11,12,122,115], donut: [5, 8,14,118,114],
  swissRoll: [6, 4,13,116,115], cake: [7, 10,7,114,117]
})

function projectFoodTile(THREE, geometry, type) {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox, size = box.getSize(new THREE.Vector3())
  const tile = BREAD_TILES[type]
  const p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i))
    let u, v
    if (type === 'baguette') {
      const along = (p.getY(i)-box.min.y)/size.y-.5
      const across = (p.getX(i)-box.min.x)/size.x-.5
      u = .5 + along*.8 + across*.25
      v = .5 - along*.8 + across*.25
    } else if (ny >= nx && ny >= nz) {
      u = (p.getX(i)-box.min.x)/size.x
      v = (box.max.z-p.getZ(i))/size.z
    } else {
      u = nx > nz ? (p.getZ(i)-box.min.z)/size.z : (p.getX(i)-box.min.x)/size.x
      v = (box.max.y-p.getY(i))/size.y
    }
    u = .03 + Math.max(0, Math.min(1,u))*.94
    v = .03 + Math.max(0, Math.min(1,v))*.94
    uv.setXY(i, (tile[0]%4+(tile[1]+u*(tile[3]-tile[1]))/128)/4,
      (Math.floor(tile[0]/4)+(tile[2]+v*(tile[4]-tile[2]))/128)/2)
  }
  geometry.userData.atlasTile = tile[0]
}

function croissantGeometry(THREE) {
  const rings = 7, sides = 10, positions = [], indices = [], uv = []
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), a = -1.35 + t * 2.7, radius = 0.005 + 0.020 * Math.pow(Math.sin(Math.PI * t), 0.6)
    for (let j = 0; j <= sides; j++) {
      const b = -Math.PI / 2 + j / sides * Math.PI * 2
      positions.push((0.061 + radius * Math.cos(b)) * Math.sin(a), radius * Math.sin(b),
        (0.061 + radius * Math.cos(b)) * Math.cos(a))
      uv.push(0, 0)
      if (i && j) {
        const k = i * (sides + 1) + j
        indices.push(k-sides-2, k-1, k, k-sides-2, k, k-sides-1)
      }
    }
  }
  for (const i of [0, rings - 1]) {
    const a = -1.35 + i / (rings - 1) * 2.7, c = positions.length / 3
    positions.push(0.061 * Math.sin(a), 0, 0.061 * Math.cos(a)); uv.push(0, 0)
    for (let j = 0; j < sides; j++) {
      const k = i * (sides + 1) + j
      if (i) indices.push(c, k, k+1); else indices.push(c, k+1, k)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.computeBoundingBox()
  const size = g.boundingBox.getSize(new THREE.Vector3()), center = g.boundingBox.getCenter(new THREE.Vector3())
  g.translate(-center.x, -center.y, -center.z)
  g.scale(0.15 / size.x, 0.048 / size.y, 0.085 / size.z)
  return g
}

function breadPrototypes(THREE) {
  const baguette = new THREE.CapsuleGeometry(0.021, 0.19, 2, 10)
  baguette.normalizeNormals()
  const round = new THREE.SphereGeometry(0.048, 10, 6)
  round.scale(1, 0.031 / 0.048, 1)
  const shape = new THREE.Shape()
  shape.moveTo(-.043,-.052); shape.lineTo(.043,-.052); shape.lineTo(.043,.022)
  shape.quadraticCurveTo(.050,.055,.026,.055)
  shape.quadraticCurveTo(0,.068,-.026,.055)
  shape.quadraticCurveTo(-.050,.055,-.043,.022); shape.closePath()
  const toast = new THREE.ExtrudeGeometry(shape,{depth:.026,bevelEnabled:false,curveSegments:3,steps:1})
  toast.translate(0,0,-.013)
  const bagel = new THREE.TorusGeometry(.032,.016,6,10)
  const donut = new THREE.TorusGeometry(.031,.017,6,12)
  const swissRoll = new THREE.CylinderGeometry(.037,.037,.085,12)
  swissRoll.rotateX(Math.PI/2)
  const cake = new THREE.BoxGeometry(.087,.073,.075)
  const prototypes = { baguette, round, croissant: croissantGeometry(THREE), toast,
    bagel, donut, swissRoll, cake }
  Object.entries(prototypes).forEach(([type,g]) => projectFoodTile(THREE,g,type))
  return prototypes
}

function addBreadContents(THREE, cabinet, resources, shelves) {
  const s = BREAD_CABINET_SPEC, innerWidth = s.width - 2 * s.sideThickness
  const prototypes = breadPrototypes(THREE), parts = [], clothParts = [], shadows = [], records = [], rows = []
  const types = [['baguette','round','toast','bagel','donut','cake'],
    ['croissant','swissRoll','bagel','donut','toast','round'],
    ['baguette','croissant','swissRoll','cake','bagel','donut']]
  const used = Object.fromEntries(Object.keys(prototypes).map(type => [type,0]))
  for (let row = 0; row < 3; row++) {
    const supportY = shelves[row].position.y
    const shapes = types[row].map(type => {
      const g = prototypes[type].clone(), index = used[type]++
      let yaw = 0
      if (type === 'baguette') {
        yaw = (index % 2 ? -35 : 35) * Math.PI / 180
        const axis = new THREE.Vector3(Math.sin(yaw) * Math.cos(Math.PI/12), Math.sin(Math.PI/12),
          -Math.cos(yaw) * Math.cos(Math.PI/12))
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0), axis))
      } else {
        if (type === 'croissant') g.rotateX(Math.PI/9)
        if (type === 'bagel' || type === 'donut') g.rotateX(-Math.PI/12)
        yaw = ((type === 'croissant' ? 180 : 0)+[-10,8,-6,10][index%4]) * Math.PI / 180
        g.rotateY(yaw)
      }
      g.computeBoundingBox()
      return { type, index, yaw, geometry: g, box: g.boundingBox.clone() }
    })
    const sumWidth = shapes.reduce((sum, item) => sum + item.box.max.x - item.box.min.x, 0)
    const span = Math.max(innerWidth * 0.65, sumWidth + 0.005 * (shapes.length-1))
    if (span > innerWidth * 0.70) throw new Error('面包灰模占用超过层板长度70%')
    const gap = (span - sumWidth) / (shapes.length-1)
    let cursor = -span / 2
    for (const item of shapes) {
      const b = item.box, x = cursor - b.min.x, y = supportY + 0.0005 - b.min.y
      const z = item.type === 'baguette' ? -s.depth/2 + s.backThickness + 0.0005 - b.min.z :
        0.004 + (item.index%2 ? .008 : -.008) - (b.min.z + b.max.z) / 2
      item.geometry.translate(x, y, z)
      const placed = b.clone().translate(new THREE.Vector3(x,y,z))
      const triangleCount = (item.geometry.index ? item.geometry.index.count : item.geometry.attributes.position.count) / 3
      records.push({ name: 'BC_' + item.type + '_' + (item.index+1), type: item.type, shelf: row,
        min: placed.min.toArray(), max: placed.max.toArray(), supportY, footGap: 0.0005,
        yawDegrees: item.yaw * 180 / Math.PI, triangles: triangleCount,
        atlasTile: BREAD_TILES[item.type][0] })
      parts.push(plainGeometry(item.geometry))
      const shadow = new THREE.PlaneGeometry((b.max.x-b.min.x)*1.06, (b.max.z-b.min.z)*0.90)
      shadow.rotateX(-Math.PI/2)
      shadow.translate((placed.min.x+placed.max.x)/2, supportY+0.0003, (placed.min.z+placed.max.z)/2)
      shadows.push(plainGeometry(shadow))
      cursor += b.max.x - b.min.x + gap
    }
    rows.push({ shelf: row, count: shapes.length, occupiedSpan: span, occupancy: span / innerWidth, gap })
    // 亚麻布保留旧2×2图集右下格；不取样新八格中的蛋糕。
    for (let i = 0; i < 3; i++) {
      const cloth = new THREE.PlaneGeometry(0.36, 0.25), cp = cloth.attributes.position, cuv = cloth.attributes.uv
      for (let j = 0; j < cp.count; j++) cuv.setXY(j, 0.75 + cp.getX(j)*0.5*(i%2?-1:1), 0.75 + cp.getY(j)*0.5)
      cloth.rotateX(-Math.PI/2)
      cloth.translate((i-1)*0.36, supportY+0.0002, 0.004)
      clothParts.push(plainGeometry(cloth))
    }
  }
  Object.values(prototypes).forEach(g => g.dispose())
  addMerged(THREE,cabinet,parts,foodMaterial(THREE,'bread_crust',resources.atlas,resources.normal,resources.surface),'BC_bread_merged')
  addMerged(THREE,cabinet,clothParts,foodMaterial(THREE,'bread_linen',resources.linenAtlas,resources.linenNormal,resources.linenSurface),'BC_linen_merged')
  addMerged(THREE,cabinet,shadows,contactMaterial(THREE,'cabinet_contact_shadow'),'BC_bread_contact')
  addGlow(THREE,cabinet,s,innerWidth,shelves,s.backThickness,'BC_cabinet_glow','cabinet_glow','bread-cabinet-glow-')
  cabinet.userData.breads = records
  cabinet.userData.shelfOccupancy = rows
}

// 材质未就绪时保留已验收的灰模；完整版本沿用相同外廓与碰撞体。
function createBreadCabinet(THREE, resources) {
  const s = BREAD_CABINET_SPEC
  const cabinet = new THREE.Group()
  cabinet.name = 'bread-cabinet'
  cabinet.position.set(s.wallX - s.depth / 2, s.bottomY + s.height / 2, s.centerZ)
  cabinet.rotation.y = -Math.PI / 2
  cabinet.userData.interactive = false
  cabinet.userData.stage = resources ? 'textured' : 'graybox'
  const parts = [], shelves = []
  const box = (w, h, d, x, y, z, kind = '') => {
    let geometry
    if (resources && kind === 'side') {
      const r = 0.003, shape = new THREE.Shape()
      shape.moveTo(-w/2+r,-h/2+r); shape.lineTo(w/2-r,-h/2+r)
      shape.lineTo(w/2-r,h/2-r); shape.lineTo(-w/2+r,h/2-r); shape.closePath()
      geometry = new THREE.ExtrudeGeometry(shape,{depth:d-2*r,bevelEnabled:true,bevelSize:r,bevelThickness:r,bevelSegments:2,steps:1})
      geometry.translate(0,0,-d/2+r)
    } else geometry = new THREE.BoxGeometry(w, h, d)
    geometry = plainGeometry(geometry)
    const p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv
    const colors = new Float32Array(p.count*3)
    for (let i = 0; i < p.count; i++) {
      const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i))
      let u, v
      if (ny>=nx && ny>=nz) { u=p.getX(i); v=p.getZ(i) }
      else if (kind==='side') { u=p.getY(i); v=nx>=nz?p.getZ(i):p.getX(i) }
      else if (nx>=nz) { u=p.getZ(i); v=p.getY(i) }
      else { u=p.getX(i); v=p.getY(i) }
      uv.setXY(i,u,v)
      const inside = kind==='back' || (kind==='side' && n.getX(i)*x<0) || n.getY(i)<-0.5
      const shade = inside ? 0.85 : 1
      colors.set([shade,shade,shade],i*3)
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    geometry.translate(x, y, z)
    parts.push(geometry)
  }
  for (const x of [-1, 1]) {
    box(s.sideThickness, s.height, s.depth, x * (s.width - s.sideThickness) / 2, 0, 0, 'side')
  }
  const innerWidth = s.width - 2 * s.sideThickness
  box(innerWidth, s.height - s.shelfThickness - s.corniceHeight, s.backThickness,
    0, (s.shelfThickness - s.corniceHeight) / 2, -s.depth / 2 + s.backThickness / 2, 'back')
  const step = (s.height - s.shelfThickness - s.corniceHeight) / 3
  for (let i = 0; i < 3; i++) {
    const y = -s.height / 2 + s.shelfThickness / 2 + i * step
    box(innerWidth, s.shelfThickness, s.depth - s.backThickness, 0, y, s.backThickness / 2)
    shelves.push(shelfAnchor(THREE,cabinet,'bread-cabinet-shelf-'+i,y+s.shelfThickness/2))
  }
  box(s.width, s.corniceHeight, s.depth, 0, (s.height - s.corniceHeight) / 2, 0)
  const geometry = mergeGeometries(parts)
  if (!geometry) throw new Error('面包柜灰模合并失败')
  parts.forEach(part => part.dispose())
  addMesh(THREE,cabinet,geometry,frameMaterial(THREE,resources&&resources.woodMap,!!resources),
    resources?'BC_cabinet_frame':'BC_cabinet_gray')
  if (resources) addBreadContents(THREE, cabinet, resources, shelves)
  cabinet.updateMatrixWorld(true)
  // 唯一的简化碰撞体；不对每块板分别创建碰撞体。
  cabinet.userData.collisionBox = new THREE.Box3().setFromObject(cabinet)
  return cabinet
}

module.exports = { createBreadCabinet, loadBreadCabinetMaterials, BREAD_CABINET_SPEC,
  _cabinetFactory: { loadMaterials:loadCabinetMaterials, plain:plainGeometry, addMesh, addMerged, shelfAnchor, frameMaterial, foodMaterial, contactMaterial, addGlow } }
