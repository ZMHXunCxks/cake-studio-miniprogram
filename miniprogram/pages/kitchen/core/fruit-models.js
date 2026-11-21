const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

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
    const image = await loadCanvasImage(canvas, '/pages/kitchen/images/fruit-toppings.png')
    if (page._disposed) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d').drawImage(image, 0, 0)
    page.fruitAtlas = new THREE.CanvasTexture(canvas)
    page.fruitAtlas.colorSpace = THREE.SRGBColorSpace
  } catch (error) {
    console.warn('水果贴图加载失败，使用基础模型', error.message)
  }
}

function fruitMaterial(color, roughness = .48) {
  return new THREE.MeshStandardMaterial({ color, roughness })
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
    color: atlas ? 0xffffff : 0xf27d69, map: atlas || null, roughness: .52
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
  const half = .011, radius = .003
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
    depth: .015, steps: 1, bevelEnabled: true, bevelSize: .0012, bevelThickness: .0012, bevelSegments: 3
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
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }))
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
  // One portion is a pinch of knife shavings. Batch the individual shards in one mesh.
  const positions = [], colors = []
  const palette = [0x45271f, 0x613a2d, 0x754534, 0x503028].map(hex => new THREE.Color(hex))
  for (let i = 0; i < 17; i++) {
    const angle = i * 2.39996, reach = .013 * Math.sqrt(i / 17)
    const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach
    const length = .0021 + .0015 * (1 + Math.sin(i * 1.7))
    const width = .0011 + .0005 * (1 + Math.cos(i * 2.3))
    const yaw = i * 1.17, y = .0003 + .0028 * (1 - reach / .013)
    const corners = [[-length, -width], [length * .8, -width * .65], [length, width * .35], [-length * .44, width]]
    const base = corners.map(([u,v]) => [x + u * Math.cos(yaw) - v * Math.sin(yaw), y, z + u * Math.sin(yaw) + v * Math.cos(yaw)])
    const top = base.map(([bx,by,bz], j) => [bx + .0003, by + .0012 + j * .00035, bz])
    const vertex = (point, color) => { positions.push(...point); colors.push(color.r, color.g, color.b) }
    const face = (a,b,c,color) => { vertex(a,color); vertex(b,color); vertex(c,color) }
    const tint = palette[i % palette.length]
    face(top[0], top[2], top[1], tint)
    face(top[0], top[3], top[2], tint)
    for (let j = 0; j < 4; j++) {
      const n = (j + 1) % 4
      face(base[j], top[n], top[j], tint)
      face(base[j], base[n], top[n], tint)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .54, side: THREE.DoubleSide }))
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
  return model
}

function cookie() {
  const group = new THREE.Group()
  const geometry = new THREE.CylinderGeometry(.013, .013, .003, 8)
  const dark = fruitMaterial(0x382b26, .95)
  for (const y of [-.003, .003]) {
    const disc = new THREE.Mesh(geometry, dark)
    disc.position.y = y
    group.add(disc)
  }
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .003, 8), fruitMaterial(0xffead2)))
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(.0013, 5, 3), dark, 8)
  const transform = new THREE.Object3D()
  for (let i = 0; i < 8; i++) {
    transform.position.set(Math.cos(i * Math.PI / 4) * .008, .0044, Math.sin(i * Math.PI / 4) * .008)
    transform.scale.set(1, .3, 1)
    transform.updateMatrix()
    dots.setMatrixAt(i, transform.matrix)
  }
  group.add(dots)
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
    model = new THREE.Mesh(new THREE.SphereGeometry(.017, 20, 12), fruitMaterial(0xa92f43, .24))
    model.scale.set(1, .25, .82)
  } else if (type === 'kiwi' || type === 'banana') {
    model = fruitSlice(type)
  } else if (['peach', 'pineapple', 'pudding'].includes(type)) {
    model = softChunk(type)
  } else if (type === 'cookie') {
    model = cookie()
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
  group.add(model)
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(filling ? .008 : .012, 20),
    new THREE.MeshBasicMaterial({ color: 0x65503d, transparent: true, opacity: .1, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = .0002
  group.add(shadow)
  group.userData.contactShadow = shadow
  group.userData.type = type
  group.userData.radius = filling ? .013 : .019
  group.rotation.y = (Math.random() - .5) * 1.3
  return group
}

module.exports = { createFruitModel, loadFruitAtlas }
