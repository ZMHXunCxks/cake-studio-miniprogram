// 厨房场景：全部用几何体参数生成，保留生产交互节点，静态外观由本地 Blender GLB 替换
// 单位按米理解：案板高 0.9m，蛋糕直径 0.3m，相机站在台前 0.72m 处

const { buildRoom } = require('./bakery-room.js')
const { buildIngredients } = require('./ingredient-models.js')
const { createBowlFill } = require('./bowl-fill.js')
const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')
const COUNTER_TOP = 0.9
// 台面整体深度偏移：正值前移、负值后移。所有台面物件统一加这个偏移。
const COUNTER_Z = -0.08

// 只叠加台面前缘收口；原桌板、抽屉、拉手及其材质不变。
function addCounterFrontRoundover(THREE, scene) {
  const existing = scene.getObjectByName('counter-front-roundover')
  if (existing) return existing
  const table = scene.getObjectByName('table')
  if (!table) return null
  let worktop = null
  table.traverse((mesh) => {
    if (mesh.isMesh && (mesh.name === 'oak_worktop' ||
      (mesh.userData.partNames || []).includes('oak_worktop'))) worktop = mesh
  })
  if (!worktop) return null
  table.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(worktop)
  const radius = 0.010
  const geometry = new THREE.CylinderGeometry(
    radius, radius, bounds.max.x - bounds.min.x, 24, 1, false, -Math.PI / 2, Math.PI
  )
  geometry.rotateZ(Math.PI / 2)
  geometry.translate((bounds.min.x + bounds.max.x) / 2, bounds.max.y - radius, bounds.max.z - radius)
  // 沿用原桌面局部坐标的木纹映射，让新增收口接续原纹理。
  const position = geometry.attributes.position
  const uv = geometry.attributes.uv
  const local = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    worktop.worldToLocal(local.fromBufferAttribute(position, i))
    uv.setXY(i, local.x * 6, local.z * 6 + local.y * 5)
  }
  const roundover = new THREE.Mesh(geometry, worktop.material)
  roundover.name = 'counter-front-roundover'
  roundover.userData.radius = radius
  roundover.userData.sourceBounds = { min: bounds.min.toArray(), max: bounds.max.toArray() }
  scene.add(roundover)
  return roundover
}

// P1-2：架上货品原来比参考图小一圈，整体放大约 14%（架板到架顶仍有富余）
const SHELF_ITEM_LAYOUT = {
  flour: { x: -1.04, size: [0.285, 0.390, 0.178] },
  sugar: { x: -0.75, size: [0.165, 0.300, 0.165] },
  milk: { x: -0.30, size: [0.160, 0.355, 0.160] },
  oil: { x: 0.12, size: [0.125, 0.428, 0.125] },
  eggs: { x: 0.58, size: [0.420, 0.090, 0.280] }
}

function fitShelfItems(THREE, ingredients) {
  for (const [name, layout] of Object.entries(SHELF_ITEM_LAYOUT)) {
    const item = ingredients.items[name]
    item.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(item)
    const size = bounds.getSize(new THREE.Vector3())
    item.scale.set(
      item.scale.x * layout.size[0] / size.x,
      item.scale.y * layout.size[1] / size.y,
      item.scale.z * layout.size[2] / size.z
    )
    item.updateMatrixWorld(true)
    const fitted = new THREE.Box3().setFromObject(item)
    const center = fitted.getCenter(new THREE.Vector3())
    item.position.x += layout.x - center.x
    item.position.y += 1.928 - fitted.min.y
    item.position.z += -1.36 - center.z
  }
}

function makeMaterials(THREE) {
  return {
    wood: new THREE.MeshStandardMaterial({ color: 0x8f5c38, roughness: 0.62, metalness: 0.02 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x4b2d1e, roughness: 0.86, metalness: 0 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x39251b, roughness: 0.95 }),
    floor: new THREE.MeshStandardMaterial({ color: 0x2c1e16, roughness: 0.92 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcfc4b4, roughness: 0.40, metalness: 0.55 }),
    sponge: new THREE.MeshStandardMaterial({ color: 0xe8c07a, roughness: 0.92 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xfff1dc, roughness: 0.58 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xfff3e2, roughness: 0.30, metalness: 0, envMapIntensity: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xd8e6dd, roughness: 0.22, metalness: 0.05 }),
    shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false })
  }
}

// 裱花袋：布袋用 Lathe 旋出轮廓（尖端细、袋身鼓、尾部收口），
// 尖端接金属花嘴，尾部打结。轮廓点决定"像不像裱花袋"，不是用锥体近似。
function buildPipingBag(THREE, mats) {
  const group = new THREE.Group()
  const clothMat = new THREE.MeshStandardMaterial({ color: 0xf3e4cd, roughness: 0.9 })

  const profile = [
    new THREE.Vector2(0.004, 0),
    new THREE.Vector2(0.01, 0.02),
    new THREE.Vector2(0.022, 0.05),
    new THREE.Vector2(0.034, 0.085),
    new THREE.Vector2(0.036, 0.11),
    new THREE.Vector2(0.026, 0.135),
    new THREE.Vector2(0.011, 0.15),   // 扎紧的细腰
    new THREE.Vector2(0.016, 0.158),
    new THREE.Vector2(0.03, 0.172),   // 扎口以上向外散开
    new THREE.Vector2(0.038, 0.182)
  ]
  const clothGeo = new THREE.LatheGeometry(profile, 32)
  // 袋口（细腰以上）按角度做径向起伏，形成散开时的褶皱，而不是光滑喇叭
  const pos = clothGeo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y > 0.152) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const angle = Math.atan2(z, x)
      const spread = (y - 0.152) / 0.03
      const ripple = 1 + Math.sin(angle * 9) * 0.22 * spread
      pos.setX(i, x * ripple)
      pos.setZ(i, z * ripple)
      pos.setY(i, y + Math.cos(angle * 9) * 0.004 * spread)
    }
  }
  clothGeo.computeVertexNormals()

  const cloth = new THREE.Mesh(clothGeo, clothMat)
  cloth.name = 'bag-cloth'
  // Lathe 默认沿 +Y 轴，转成沿 +X：花嘴朝蛋糕，袋尾朝玩家
  cloth.rotation.z = -Math.PI / 2
  group.add(cloth)

  // 扎口：细腰处的一圈扎带
  const tie = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0035, 8, 20), mats.woodDark)
  tie.rotation.y = Math.PI / 2
  tie.position.x = 0.15
  group.add(tie)

  // 星形齿嘴（能挤出花边的那种）：Lathe 做出锥形金属外壳，
  // 越靠近尖端齿越深，8 齿。Lathe 本身无盖，尖端天然是开口。
  const nozzleProfile = [
    new THREE.Vector2(0.0075, 0),
    new THREE.Vector2(0.007, 0.004),
    new THREE.Vector2(0.0058, 0.012),
    new THREE.Vector2(0.0042, 0.02)
  ]
  const nozzleGeo = new THREE.LatheGeometry(nozzleProfile, 64)
  const np = nozzleGeo.attributes.position
  for (let i = 0; i < np.count; i++) {
    const y = np.getY(i)
    const x = np.getX(i)
    const z = np.getZ(i)
    const angle = Math.atan2(z, x)
    const tipFactor = Math.min(y / 0.02, 1)
    const star = 1 + Math.cos(angle * 8) * 0.38 * tipFactor
    np.setX(i, x * star)
    np.setZ(i, z * star)
  }
  nozzleGeo.computeVertexNormals()
  const nozzle = new THREE.Mesh(nozzleGeo, mats.metal)
  nozzle.rotation.z = Math.PI / 2
  // 花嘴不预先装在袋上：初始放案板，由"装花嘴"步骤移动到袋口

  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), clothMat)
  knot.scale.set(1.2, 0.8, 0.8)
  knot.position.x = 0.147
  group.add(knot)

  return { group, nozzle }
}

// 抹刀：圆头刀片（Shape 拉伸，不是方体）+ 金属刀颈 + 木柄 + 两颗铆钉
function buildSpatula(THREE, mats) {
  const group = new THREE.Group()

  const halfWidth = 0.017
  const straight = 0.12
  const shape = new THREE.Shape()
  shape.moveTo(-halfWidth, 0)
  shape.lineTo(-halfWidth, straight)
  shape.quadraticCurveTo(-halfWidth, straight + 0.018, 0, straight + 0.024)
  shape.quadraticCurveTo(halfWidth, straight + 0.018, halfWidth, straight)
  shape.lineTo(halfWidth, 0)
  shape.lineTo(-halfWidth, 0)

  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.003, bevelEnabled: false, curveSegments: 12 }),
    mats.metal
  )
  // 画在 XY 平面的轮廓转成平躺，刀尖朝案板里侧
  blade.rotation.x = -Math.PI / 2
  group.add(blade)

  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.02), mats.metal)
  neck.position.set(0, 0.004, 0.01)
  group.add(neck)

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.016, 0.085), mats.woodDark)
  grip.position.set(0, 0.01, 0.055)
  group.add(grip)

  ;[0.035, 0.07].forEach((z) => {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.002, 8), mats.metal)
    rivet.position.set(0, 0.019, z)
    group.add(rivet)
  })

  return group
}

// 锯齿刀：长刀片 + 一侧真实锯齿轮廓（不是贴图），与抹刀并排摆放
function buildSerratedKnife(THREE, mats) {
  const group = new THREE.Group()

  const halfWidth = 0.013
  const length = 0.335
  const tooth = 0.011
  const depth = 0.005

  const shape = new THREE.Shape()
  shape.moveTo(-halfWidth, 0)
  shape.lineTo(-halfWidth, length - 0.02)
  shape.quadraticCurveTo(-halfWidth, length, 0, length)
  shape.lineTo(halfWidth, length - 0.02)
  // 沿长边回程时逐齿刻画，俯视能直接看到锯齿形状
  for (let y = length - 0.02; y > 0.012; y -= tooth) {
    shape.lineTo(halfWidth - depth, y - tooth / 2)
    shape.lineTo(halfWidth, y - tooth)
  }
  shape.lineTo(halfWidth, 0)
  shape.lineTo(-halfWidth, 0)

  const blade = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.0025, bevelEnabled: false, curveSegments: 10 }),
    mats.metal
  )
  blade.rotation.x = -Math.PI / 2
  group.add(blade)

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.09), mats.woodDark)
  grip.position.set(0, 0.01, 0.052)
  group.add(grip)

  ;[0.028, 0.068].forEach((z) => {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.002, 8), mats.metal)
    rivet.position.set(0, 0.02, z)
    group.add(rivet)
  })

  return group
}

// 烤箱：外壳 + 玻璃门 + 门把手 + 双旋钮 + 指示灯。
// glowMat 是炉内灯光（烘烤时转橙），lampMat 是指示灯，供流程状态驱动。
function buildOven(THREE, mats) {
  const group = new THREE.Group()
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d6, roughness: 0.4, metalness: 0.35 })
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.5 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.32), shellMat)
  body.position.y = 0.14
  group.add(body)

  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.012), darkMat)
  doorFrame.position.set(0, 0.125, 0.163)
  group.add(doorFrame)

  const glowMat = new THREE.MeshBasicMaterial({ color: 0x241a14 })
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.145), glowMat)
  glass.position.set(0, 0.125, 0.171)
  group.add(glass)

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.016, 0.02), mats.metal)
  handle.position.set(0, 0.245, 0.178)
  group.add(handle)

  ;[-0.12, 0.12].forEach((x) => {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 16), darkMat)
    knob.rotation.x = Math.PI / 2
    knob.position.set(x, 0.262, 0.165)
    group.add(knob)
  })

  const lampMat = new THREE.MeshBasicMaterial({ color: 0x777770 })
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), lampMat)
  lamp.position.set(0.175, 0.262, 0.166)
  group.add(lamp)

  return { group, glowMat, lampMat }
}

// 电子秤：秤体 + 托盘 + 显示窗。克数用 HUD 文字展示，不在 3D 里贴字（省一次文字纹理开销）
function buildScale(THREE, mats) {
  const group = new THREE.Group()
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.45, metalness: 0.2 })

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.024, 0.22), bodyMat)
  body.position.y = 0.012
  group.add(body)

  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.008, 32), mats.metal)
  plate.position.set(0, 0.028, -0.01)
  group.add(plate)

  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.1, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x2f4a3a })
  )
  display.position.set(0, 0.014, 0.111)
  group.add(display)

  return group
}

// 蛋黄糊碗（放秤上）：面粉 + 牛奶 + 油 + 4 颗蛋黄 → 蛋黄糊 → 翻拌后的最终面糊
function buildYolkBowl(THREE, mats) {
  const group = new THREE.Group()
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d8, roughness: 0.3, metalness: 0, side: THREE.DoubleSide
  })
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.045, 0.004),
    new THREE.Vector2(0.075, 0.022),
    new THREE.Vector2(0.098, 0.05),
    new THREE.Vector2(0.108, 0.075)
  ]
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 36), bowlMat))

  const contents = {}
  const addContent = (key, mesh) => {
    mesh.visible = false
    contents[key] = mesh
    group.add(mesh)
  }

  const flour = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xfbf6ec, roughness: 1 })
  )
  flour.scale.set(1, 0.42, 1)
  flour.position.set(-0.009, 0.028, 0)
  addContent('flour', flour)

  addContent('milk', createBowlFill(THREE, profile, .028, 0xfdf8ee, .25))
  addContent('oil', createBowlFill(THREE, profile, .036, 0xe8b73c, .23))

  // N7 细砂糖：称料时先落在蛋黄碗，分蛋后按工艺分一部分到蛋白碗
  const sugar = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 })
  )
  sugar.scale.set(1, 0.5, 1)
  sugar.position.set(0.014, 0.03, 0.012)
  addContent('sugar', sugar)

  const yolks = new THREE.Group()
  ;[[-0.035, 0.02], [0.03, 0.03], [-0.005, -0.03], [0.04, -0.025]].forEach(([x, z]) => {
    const yolk = new THREE.Mesh(
      new THREE.SphereGeometry(0.019, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xf5a623, roughness: 0.35 })
    )
    yolk.scale.set(1, 0.55, 1)
    yolk.position.set(x, 0.034, z)
    yolks.add(yolk)
  })
  addContent('yolks', yolks)

  addContent('yolkBatter', createBowlFill(THREE, profile, .048, 0xf0c777))
  addContent('finalBatter', createBowlFill(THREE, profile, .063, 0xf6e2b4))

  return { group, contents }
}

// 奶油陶瓷蛋白碗：蛋白液 → 泡沫（体积膨胀）→ 硬性发泡的尖角
function buildWhiteBowl(THREE, mats) {
  const group = new THREE.Group()
  const bowlMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d8, roughness: 0.3, metalness: 0, side: THREE.DoubleSide
  })
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.05, 0.005),
    new THREE.Vector2(0.085, 0.026),
    new THREE.Vector2(0.108, 0.058),
    new THREE.Vector2(0.118, 0.085)
  ]
  group.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 36), bowlMat))

  const contents = {}
  const addContent = (key, mesh) => {
    mesh.visible = false
    contents[key] = mesh
    group.add(mesh)
  }

  const whites = createBowlFill(THREE, profile, .027, 0xeee6cd, .24)
  addContent('whites', whites)
  // N7 蛋白用糖：分蛋后从蛋黄碗分过来，whip 阶段分三次撒完
  const sugar = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 })
  )
  sugar.scale.set(1, 0.5, 1)
  sugar.position.set(0.02, 0.03, -0.012)
  sugar.userData.fullScale = 0.5
  addContent('sugar', sugar)
  const foam = createBowlFill(THREE, profile, .029, 0xfffaf0, .38, true)
  addContent('foam', foam)
  // Each pull starts in a broad fold, tapers off-centre and leaves a fine hooked tip.
  const peaks = new THREE.Group()
  const peakGeo = new THREE.LatheGeometry([
    new THREE.Vector2(.020, -.003), new THREE.Vector2(.015, .002),
    new THREE.Vector2(.010, .006), new THREE.Vector2(.006, .012),
    new THREE.Vector2(.003, .017), new THREE.Vector2(.0013, .021), new THREE.Vector2(.00015, .024)
  ], 24)
  const vertices = peakGeo.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i)
    const t = Math.max(0, y / .024)
    const crease = 1 + .16 * Math.sin(3 * Math.atan2(z, x) - t * 3)
    vertices.setXYZ(i, x * crease + .009 * t * t, y, z * crease * .83 + .002 * t)
  }
  peakGeo.computeVertexNormals()
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996
    const r = .087 * Math.sqrt(i / 17)
    const peak = new THREE.Mesh(peakGeo, foam.material)
    const width = .74 + .25 * Math.cos(a * 2)
    peak.position.set(Math.cos(a) * r, .001, Math.sin(a) * r)
    peak.rotation.y = -a + .7
    peak.scale.set(width, .72 + .34 * Math.cos(a + .45), width)
    peaks.add(peak)
  }
  peaks.position.y = .065
  addContent('peaks', peaks)

  return { group, contents }
}

// 打蛋器：细柄 + 三圈交叉金属丝
function buildWhisk(THREE, mats) {
  const group = new THREE.Group()
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(.007, .009, .075, 12), mats.woodDark)
  handle.position.y = .104
  group.add(handle)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(.006, .008, .012, 12), mats.metal)
  collar.position.y = .064
  group.add(collar)
  const loopGeometry = new THREE.TorusGeometry(.018, .0012, 5, 24)
  for (let i = 0; i < 5; i++) {
    const loop = new THREE.Mesh(loopGeometry, mats.metal)
    loop.position.y = .029
    loop.rotation.y = i * Math.PI / 5
    loop.scale.set(1, 1.55, 1)
    group.add(loop)
  }
  return group
}

function buildKitchen(THREE) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x2b1d16)
  scene.fog = new THREE.Fog(0x2b1d16, 5, 13)

  const mats = makeMaterials(THREE)
  const M = (geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    scene.add(mesh)
    return mesh
  }

  require('./render-style.js').lightKitchen(scene)

  // 地面与后墙
  const walls = buildRoom(THREE, scene, COUNTER_TOP, mats.wood)

  // 案板与桌腿
  M(new THREE.BoxGeometry(2.4, 0.08, 1.2), mats.wood, 0, COUNTER_TOP - 0.04, 0).name = 'legacy-worktop'
  M(new THREE.BoxGeometry(2.4, 0.5, 1.16), mats.woodDark, 0, COUNTER_TOP - 0.36, 0).name = 'legacy-table-body'

  const shelfWood = mats.wood.clone()
  shelfWood.name = 'warm_oak'
  // 两层共用现有木纹；下层顶面高度不变，四件原料不移动。
  const shelfThickness = 0.05, shelfRadius = 0.006
  const shelfLevels = [
    { name: 'back-wall-shelf', width: 2.6, depth: 0.30, y: 1.9025, supports: [-1.10, -.37, .37, 1.10] },
    { name: 'back-wall-shelf-upper', width: 2.5, depth: 0.26, y: 2.50, supports: [-1.225, 1.225] }
  ]
  for (const level of shelfLevels) {
    const halfDepth = level.depth / 2, halfHeight = shelfThickness / 2, r = shelfRadius
    const profile = new THREE.Shape()
    profile.moveTo(-halfDepth, -halfHeight)
    profile.lineTo(halfDepth-r, -halfHeight)
    profile.quadraticCurveTo(halfDepth, -halfHeight, halfDepth, -halfHeight+r)
    profile.lineTo(halfDepth, halfHeight-r)
    profile.quadraticCurveTo(halfDepth, halfHeight, halfDepth-r, halfHeight)
    profile.lineTo(-halfDepth, halfHeight)
    profile.closePath()
    const geometry = new THREE.ExtrudeGeometry(profile, {
      depth: level.width, steps: 1, bevelEnabled: false, curveSegments: 4
    })
    geometry.rotateY(-Math.PI / 2)
    geometry.translate(level.width / 2, 0, 0)
    const pos = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i))
      // 现有 512px 木纹每米重复一次，顶面木纹沿架板长边。
      uv.setXY(i, nx >= ny && nx >= nz ? pos.getZ(i) : pos.getX(i),
        ny >= nx && ny >= nz ? pos.getZ(i) : pos.getY(i))
    }
    const board = M(geometry, shelfWood, 0, level.y, -1.5 + level.depth / 2)
    board.name = level.name
    board.userData = { width: level.width, depth: level.depth, thickness: shelfThickness, frontRadius: shelfRadius }
  }
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, metalness: .35, roughness: .75 })
  const bracketShape = new THREE.Shape()
  bracketShape.moveTo(-.13, 0)
  bracketShape.lineTo(.13, 0)
  bracketShape.lineTo(-.13, -.22)
  bracketShape.closePath()
  const bracketGeo = new THREE.ExtrudeGeometry(bracketShape, { depth: .03, bevelEnabled: false })
  const bracketParts = []
  for (const level of shelfLevels) {
    for (const x of level.supports) {
      const geometry = bracketGeo.clone()
      geometry.scale((level.depth / 2 - .02) / .13, 1, 1)
      geometry.rotateY(Math.PI / 2)
      geometry.translate(x - .015, level.y - shelfThickness / 2, -1.5 + level.depth / 2)
      bracketParts.push(geometry)
    }
  }
  const brackets = new THREE.Mesh(mergeGeometries(bracketParts), iron)
  brackets.name = 'back-wall-shelf-brackets'
  brackets.userData.supportCount = bracketParts.length
  scene.add(brackets)
  bracketGeo.dispose()
  bracketParts.forEach(geometry => geometry.dispose())

  // 工具平放在案板上，整体抬高到案板面之上，避免半截插进木头里
  const bag = buildPipingBag(THREE, mats)
  bag.group.position.set(0.52, COUNTER_TOP + 0.037, COUNTER_Z + 0.16)
  bag.group.rotation.y = -0.5
  scene.add(bag.group)

  // 星形花嘴放在案板右前方，等待安装
  const nozzle = bag.nozzle
  nozzle.position.set(0.8, COUNTER_TOP + 0.01, COUNTER_Z + 0.32)
  scene.add(nozzle)

  const spatula = buildSpatula(THREE, mats)
  spatula.position.set(-0.58, COUNTER_TOP + 0.004, 0.16)
  spatula.rotation.y = 0.45
  scene.add(spatula)

  // 锯齿刀与抹刀并排，间距 0.22m，角度一致，保证两把刀都完整可见
  const serrated = buildSerratedKnife(THREE, mats)
  serrated.position.set(-0.36, COUNTER_TOP + 0.004, COUNTER_Z + 0.16)
  serrated.rotation.y = 0.45
  scene.add(serrated)

  // 烤箱放在案板右后方，与裱花袋前后错开，互不遮挡
  const oven = buildOven(THREE, mats)
  oven.group.position.set(0.52, COUNTER_TOP, -0.28)
  oven.group.rotation.y = -0.25
  scene.add(oven.group)

  // 称重区：电子秤 + 搅拌碗，放案板左后方，与前方两把刀不冲突
  const scale = buildScale(THREE, mats)
  scale.position.set(-0.62, COUNTER_TOP, -0.32)
  scene.add(scale)

  const bowlA = buildYolkBowl(THREE, mats)
  bowlA.group.position.set(-0.62, COUNTER_TOP + 0.032, -0.33)
  scene.add(bowlA.group)

  // 蛋白碗放秤右侧：分蛋时蛋清进这只碗
  const bowlB = buildWhiteBowl(THREE, mats)
  bowlB.group.position.set(-0.3, COUNTER_TOP, -0.26)
  scene.add(bowlB.group)

  // 四种原料的底部贴住后墙长架。
  const ingredients = buildIngredients(THREE, mats)
  ingredients.group.position.set(0, 0, 0)
  scene.add(ingredients.group)
  // 五种原料的底部贴住后墙长架（N7 新增细砂糖，排在面粉与牛奶之间）。
  ingredients.items.flour.position.set(SHELF_ITEM_LAYOUT.flour.x, 1.928, -1.36)
  ingredients.items.sugar.position.set(-0.75, 1.928, -1.36)
  ingredients.items.milk.position.set(-0.30, 1.928, -1.36)
  ingredients.items.oil.position.set(0.12, 1.928, -1.36)
  ingredients.items.eggs.position.set(0.58, 1.928, -1.36)
  fitShelfItems(THREE, ingredients)

  const whisk = buildWhisk(THREE, mats)
  whisk.position.set(-0.92, COUNTER_TOP + .023, 0.02)
  whisk.rotation.z = -Math.PI / 2
  scene.add(whisk)

  // 转盘 + 托盘 + 蛋糕胚（两层）
  const turntable = new THREE.Group()
  scene.add(turntable)
  const addToTable = (geo, mat, y) => {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = y
    turntable.add(mesh)
    return mesh
  }

  addToTable(new THREE.CylinderGeometry(0.2, 0.16, 0.025, 40), mats.metal, COUNTER_TOP + 0.012)
  addToTable(new THREE.CylinderGeometry(0.185, 0.172, 0.030, 48), mats.ceramic, COUNTER_TOP + 0.023)
  // 厚边圆角：让转盘有参考图的厚盘感，顶面仍在 COUNTER_TOP + 0.038，蛋糕落点不变
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.180, 0.010, 10, 48), mats.ceramic)
  rim.rotation.x = Math.PI / 2
  rim.position.y = COUNTER_TOP + 0.038
  rim.name = 'turntable-rim'
  turntable.add(rim)

  const cake = new THREE.Group()
  cake.position.y = COUNTER_TOP + 0.055
  turntable.add(cake)

  // 简洁完整的蛋糕胚：不叠加任何夹层。
  // 生胚颜色偏白，烤熟后转为金黄，用颜色变化表达"烤胚"这一步的结果。
  const spongeMat = new THREE.MeshStandardMaterial({ color: 0xf2e2bd, roughness: 0.95 })
  // A repeatable crumb pattern follows the sponge when a slice leaves the stack.
  const crumbSize = 128
  const crumbPixels = new Uint8Array(crumbSize*crumbSize*4)
  let seed = 17
  for (let i=0; i<crumbSize*crumbSize; i++) {
    seed = (Math.imul(seed,1664525)+1013904223)>>>0
    const grain = seed/4294967296
    const c = grain<.075 ? 145+grain*270 : 216+grain*39
    crumbPixels.set([c,c*.985,c*.95,255],4*i)
  }
  const crumb = new THREE.DataTexture(crumbPixels,crumbSize,crumbSize,THREE.RGBAFormat)
  crumb.wrapS = crumb.wrapT = THREE.RepeatWrapping
  crumb.repeat.set(3,1)
  crumb.magFilter = THREE.LinearFilter
  crumb.minFilter = THREE.LinearMipmapLinearFilter
  crumb.generateMipmaps = true
  crumb.needsUpdate = true
  spongeMat.map = crumb
  const sponge = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 48), spongeMat)
  sponge.position.y = 0.07
  sponge.visible = true // 出炉到第一刀之前保持完整蛋糕胚外形
  cake.add(sponge)

  // 三片蛋糕胚：初始无缝叠放，切片后分离，夹心逐层组装
  const SLICE_H = 0.14 / 3
  const slices = []
  for (let i = 0; i < 3; i++) {
    const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, SLICE_H, 48), spongeMat)
    slice.position.y = SLICE_H * (i + 0.5)
    slice.visible = false
    cake.add(slice)
    slices.push(slice)
  }
  const remainder = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, SLICE_H * 2, 48), spongeMat)
  remainder.position.y = SLICE_H
  remainder.visible = false
  cake.add(remainder)

  // 每层夹心：条纹奶油（裱花袋挤出）+ 光滑奶油（抹刀抹平后）+ 水果组
  // 都挂在对应切片下，切片移动时一起移动
  const makeFilling = (slice) => {
    const ridge = new THREE.Mesh(
      new THREE.CircleGeometry(0.144, 48),
      new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.7, transparent: true, alphaTest: 0.35 })
    )
    ridge.rotation.x = -Math.PI / 2
    ridge.position.y = SLICE_H / 2 + 0.002
    ridge.visible = false
    slice.add(ridge)

    const smooth = new THREE.Mesh(
      new THREE.CircleGeometry(0.144, 48),
      new THREE.MeshStandardMaterial({ color: 0xfff6e8, roughness: 0.5, transparent: true, alphaTest: 0.35 })
    )
    smooth.rotation.x = -Math.PI / 2
    smooth.position.y = SLICE_H / 2 + 0.004
    smooth.visible = false
    slice.add(smooth)

    const fruits = new THREE.Group()
    fruits.position.y = SLICE_H / 2 + 0.006
    slice.add(fruits)

    const seam = new THREE.Mesh(new THREE.CylinderGeometry(.142,.144,.013,48),smooth.material)
    seam.position.y = SLICE_H/2+.007
    seam.visible = false
    slice.add(seam)
    return { ridge, smooth, fruits, seam }
  }
  const fillings = [makeFilling(slices[0]), makeFilling(slices[1])]

  // 外层奶油：侧面与顶面各一对（条纹 / 光滑）
  const makeOuter = (isSide) => {
    const geo = isSide
      ? new THREE.CylinderGeometry(0.157, 0.157, 0.142, 64, 1, true)
      : new THREE.CircleGeometry(0.157, 64)
    if (!isSide) {
      const position = geo.attributes.position
      for (let i = 0; i < position.count; i++) {
        const radius = Math.hypot(position.getX(i), position.getY(i)) / .157
        position.setZ(i, .010 * Math.max(0, 1 - radius * radius))
      }
      position.needsUpdate = true
      geo.computeVertexNormals()
    }
    const ridge = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: 0xfff6e8, roughness: 0.7, transparent: true, alphaTest: 0.35
    }))
    const smooth = new THREE.Mesh(geo.clone(), new THREE.MeshStandardMaterial({
      color: 0xfff6e8, roughness: 0.5, transparent: true, alphaTest: 0.35
    }))
    if (!isSide) {
      ridge.rotation.x = -Math.PI / 2
      smooth.rotation.x = -Math.PI / 2
      ridge.position.y = 0.141
      smooth.position.y = 0.142
    } else {
      ridge.position.y = 0.071
      smooth.position.y = 0.071
    }
    ridge.visible = false
    smooth.visible = false
    cake.add(ridge)
    cake.add(smooth)
    return { ridge, smooth }
  }
  const outer = { side: makeOuter(true), top: makeOuter(false) }
  const lip = new THREE.Mesh(new THREE.TorusGeometry(.1515,.0055,10,64),outer.top.smooth.material)
  lip.rotation.x = -Math.PI/2
  lip.position.y = .138
  lip.visible = false
  cake.add(lip)
  outer.lip = lip

  // 蛋糕模具：混合完成后生胚带模出现，出炉即脱模
  const pan = new THREE.Mesh(
    new THREE.CylinderGeometry(0.156, 0.156, 0.145, 48, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xb9b2a6, roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide
    })
  )
  pan.position.y = 0.0725
  cake.add(pan)
  // 模具底：默认隐藏，只在倒扣时显示。模具本身是无底圆筒，
  // 不加底的话翻面后和正放看不出区别（蛋糕是上下对称圆柱）。
  const panBottom = new THREE.Mesh(
    new THREE.CircleGeometry(0.156, 48),
    new THREE.MeshStandardMaterial({
      color: 0xb9b2a6, roughness: 0.35, metalness: 0.8, side: THREE.DoubleSide
    })
  )
  panBottom.rotation.x = Math.PI / 2
  panBottom.position.y = -0.0725 - 0.002
  panBottom.visible = false
  pan.add(panBottom)

  // 流程起点是称料，不是现成的胚：混合完成前转盘上不放蛋糕
  cake.visible = false

  // 假阴影：不开实时阴影（手机上很吃性能），用半透明圆片代替
  const shadow = M(new THREE.CircleGeometry(0.26, 32), mats.shadow, 0, COUNTER_TOP + 0.001, 0)
  shadow.name='legacy-contact-shadow'
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y += .002

  // 相机：第一人称，站在案板前，初始视线略俯落在蛋糕中心
  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 30)
  camera.position.set(.05, 1.50, 1.26)
  const target = new THREE.Vector3(-.06, 1.30, -.42)

  return {
    scene, camera, target, cake, turntable, mats, COUNTER_TOP,
    oven, spongeMat, pan, panBottom, scale, bowlA, bowlB, ingredients, whisk,
    bag: bag.group, nozzle, spatula, serrated, sponge, slices, remainder, fillings, outer, SLICE_H,
    walls
  }
}

module.exports = { buildKitchen, COUNTER_TOP, COUNTER_Z, fitShelfItems, addCounterFrontRoundover }
