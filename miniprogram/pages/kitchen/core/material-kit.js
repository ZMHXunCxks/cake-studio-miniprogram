// 材质套件：加载一次 GPT 生成的木纹，挂到架子、抽屉内芯这些"木头面"上。
// 用 MirroredRepeat 平铺，接缝自然消失，不需要原图严格无缝。
const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { buildPackage, buildEggTray } = require('./runtime-models.js')
const { fitShelfItems } = require('./scene-kitchen.js')
const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')

async function loadTiled(page, canvasId, url, repeatX = 2, repeatY = 2) {
  const canvas = await page.getCanvas(canvasId)
  const img = await loadCanvasImage(canvas, url)
  if (!(img.width > 0)) throw new Error('贴图尺寸无效')
  canvas.width = img.width
  canvas.height = img.height
  canvas.getContext('2d').drawImage(img, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

// 只替换"本来就是木头"的表面，避免把贴图糊到陶瓷/金属上
function applyWood(scene, texture) {
  const targets = []
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return
    if (o.name === 'back-wall-shelf') targets.push(o)
    if (o.parent && o.parent.name === 'drawer-overlay' && o.material.map) targets.push(o)
  })
  for (const mesh of targets) {
    const material = mesh.material
    if (material.map) material.map.dispose()
    material.map = texture
    material.color.setHex(0xffffff)
    material.roughness = 0.55
    material.metalness = 0
    material.needsUpdate = true
  }
  return targets.length
}

// 卡纸：面粉袋、蛋托这类牛皮纸表面
function applyKraft(scene, texture) {
  let count = 0
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return
    if (o.material.name !== 'kraft_paper') return
    o.material.map = texture
    o.material.color.setHex(0xffffff)
    o.material.bumpMap = texture
    o.material.bumpScale = 0.0012
    o.material.needsUpdate = true
    count++
  })
  return count
}

async function loadKraftMaterial(page, scene) {
  try {
    const texture = await loadTiled(page, '#tex-kraft', '/pages/kitchen/images/mat-kraft.webp', 1, 1)
    const count = applyKraft(scene, texture)
    page._kraftTexture = texture
    return count
  } catch (error) {
    console.warn('牛皮纸贴图加载失败，沿用程序化纸纹', error.message)
    return 0
  }
}

async function loadWoodMaterial(page, scene) {
  try {
    const texture = await loadTiled(page, '#tex-wood', '/pages/kitchen/images/mat-wood.webp', 2, 2)
    const count = applyWood(scene, texture)
    page._woodTexture = texture
    return count
  } catch (error) {
    console.warn('木纹贴图加载失败，沿用程序化木纹', error.message)
    return 0
  }
}

// GLB 自带的外壳会把程序化货品盖住：在场景装载完成后再换一次，确保生效
function rebuildPackages(scene, ingredients, assets) {
  if (!ingredients || ingredients._shelfPrepared) return 0
  let count = 0
  for (const name of ['flour', 'milk', 'oil']) {
    const group = ingredients.items && ingredients.items[name]
    const keep = ingredients.contents && ingredients.contents[name] && ingredients.contents[name].mesh
    const keepCap = name === 'oil' && group && group.userData.cap
    if (!group) continue
    for (const child of group.children.slice()) {
      if (child === keep || child === keepCap) continue
      child.removeFromParent()
    }
    // 纸袋和折顶奶盒使用程序化外壳，油瓶复用 GLB。
    const shell = assets && name === 'oil' ? assets.create(name + '_shell') : buildPackage(name)
    if (shell) {
      group.add(shell)
      group.userData.cap = keepCap || shell.userData.cap || null
      if (name === 'oil' && keep) {
        group.updateMatrixWorld(true)
        const bounds = new THREE.Box3().setFromObject(shell)
        const scale = group.getWorldScale(new THREE.Vector3())
        const liquid = ingredients.contents.oil
        liquid.height = (bounds.max.y - bounds.min.y) / scale.y * 2 / 3
        liquid.bottom = group.worldToLocal(bounds.min.clone()).y + 0.003
        keep.geometry.dispose()
        keep.geometry = new THREE.CylinderGeometry(0.023, 0.025, liquid.height, 24)
        keep.position.y = liquid.bottom + liquid.height / 2
      }
      count++
    }
  }
  const eggs = ingredients.items && ingredients.items.eggs
  if (eggs && !eggs.getObjectByName('egg_tray')) {
    for (const child of eggs.children.slice()) {
      if (!(ingredients.eggMeshes || []).includes(child)) child.removeFromParent()
    }
    const tray = assets ? assets.create('egg_tray') : buildEggTray()
    eggs.add(tray)
    for (const egg of ingredients.eggMeshes || []) {
      egg.scale.y = 1.28
      eggs.updateMatrixWorld(true)
      const origin = egg.getWorldPosition(new THREE.Vector3())
      origin.y += 1
      const contact = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(tray, true)[0]
      if (contact) {
        const bottom = new THREE.Box3().setFromObject(egg).min.y
        egg.position.y += (contact.point.y + 0.0005 - bottom) / eggs.getWorldScale(new THREE.Vector3()).y
      }
    }
    count++
  }
  try { fitShelfItems(require('../libs/three.js'), ingredients) } catch (e) {}
  ingredients._shelfPrepared = true
  return count
}


// ---------- GLB 材质统一：GLB 里没有任何 UV，也没有贴图，全部是平涂色 ----------
// 这里给关键材质补 UV（按世界尺寸做盒式投影，保证贴图密度一致），再挂 GPT 贴图。
const TILE = 0.34   // 每 0.34m 重复一次贴图

function ensureBoxUV(geo, tile = TILE) {
  if (geo.attributes.uv) return false
  const pos = geo.attributes.position
  const normal = geo.attributes.normal
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal ? normal.getX(i) : 0)
    const ny = Math.abs(normal ? normal.getY(i) : 0)
    const nz = Math.abs(normal ? normal.getZ(i) : 0)
    let u, v
    if (nx >= ny && nx >= nz) { u = pos.getZ(i) / tile; v = pos.getY(i) / tile }
    else if (ny >= nz) { u = pos.getX(i) / tile; v = pos.getZ(i) / tile }
    else { u = pos.getX(i) / tile; v = pos.getY(i) / tile }
    uv[i * 2] = u
    uv[i * 2 + 1] = v
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return true
}

// 按实际世界尺寸补 UV，避免平均缩放造成纸纹横纵密度不一致。
function ingredientUV(mesh, texture, milkBodyBounds) {
  mesh.updateWorldMatrix(true, false)
  const pos = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal
  const uv = new Float32Array(pos.count * 2), point = new THREE.Vector3(), n = new THREE.Vector3()
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)
  const image = texture && texture.image, tw = image ? image.width : 512, th = image ? image.height : 512
  for (let i = 0; i < pos.count; i++) {
    point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
    n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize()
    const nx = Math.abs(n.x), ny = Math.abs(n.y), nz = Math.abs(n.z)
    let u, v
    if (milkBodyBounds) {
      const b = milkBodyBounds, w = b.max.x - b.min.x, d = b.max.z - b.min.z
      if (ny >= nx && ny >= nz) {
        u = point.x - b.min.x
        v = 0.20 + (point.z - (b.min.z + b.max.z) / 2) * 512 / th
      } else {
        if (nx >= nz) u = n.x > 0 ? w + b.max.z - point.z : 2*w + d + point.z - b.min.z
        else u = n.z > 0 ? point.x - b.min.x : w + d + b.max.x - point.x
        const waveY = b.min.y + (b.max.y - b.min.y) * 0.40
        // DataTexture 首行是原图上缘：越往上越取奶油白，波浪保留在盒身下部。
        v = 0.57 - (point.y - waveY) * 512 / th
      }
      u = 0.5 + (u - (w + d)) * 512 / tw
    } else {
      if (nx >= ny && nx >= nz) { u = point.z; v = point.y }
      else if (ny >= nz) { u = point.x; v = point.z }
      else { u = point.x; v = point.y }
      u *= 512 / tw
      v *= 512 / th
    }
    uv[i*2] = u
    uv[i*2+1] = v
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  mesh.userData.texelDensity = 512
}

function mergeShelfMeshes(target, others) {
  if (!others.length) return
  target.updateWorldMatrix(true, false)
  const inverse = target.matrixWorld.clone().invert(), transform = new THREE.Matrix4()
  const parts = [target, ...others].map(mesh => {
    mesh.updateWorldMatrix(true, false)
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    return geometry.applyMatrix4(transform.multiplyMatrices(inverse, mesh.matrixWorld))
  })
  const merged = mergeGeometries(parts)
  if (!merged) throw new Error('原料静态外观合并失败')
  target.geometry.dispose()
  target.geometry = merged
  for (const mesh of others) { mesh.removeFromParent(); mesh.geometry.dispose() }
  parts.forEach(geometry => geometry.dispose())
}

function batchShelfEggs(ingredients) {
  const group = ingredients.items.eggs
  const _rel = new THREE.Matrix4(), _inv = new THREE.Matrix4()
  if (group.getObjectByName('shelf-egg-instances')) return
  const eggs = ingredients.eggMeshes
  const batch = new THREE.InstancedMesh(eggs[0].geometry, eggs[0].material, eggs.length)
  batch.name = 'shelf-egg-instances'
  batch.userData.eggRenderBatch = true
  batch.frustumCulled = false
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  // 原鸡蛋对象保留给逐枚隐藏/恢复逻辑，仅其显示交由一次实例绘制承担。
  eggs.forEach(egg => egg.layers.set(1))
  batch.onBeforeRender = () => {
    let count = 0
    for (const egg of eggs) {
      if (!egg.visible) continue
      // R3：鸡蛋可能被 scene.attach 到场景根节点做飞行动画，此时 position 已是世界坐标，
      // 不能再用局部矩阵（否则会被画到蛋托坐标系下的错误位置，看起来像没飞）。
      // 统一用「相对本 batch 的矩阵」= batch 世界矩阵的逆 × 鸡蛋世界矩阵。
      egg.updateMatrix()
      if (egg.parent === group) {
        batch.setMatrixAt(count++, egg.matrix)
      } else {
        batch.updateMatrixWorld(true)
        egg.updateMatrixWorld(true)
        _rel.multiplyMatrices(_inv.copy(batch.matrixWorld).invert(), egg.matrixWorld)
        batch.setMatrixAt(count++, _rel)
      }
    }
    batch.count = count
    batch.instanceMatrix.needsUpdate = true
  }
  batch.onBeforeRender()
  group.add(batch)
}

async function shelfIngredientMaterials(page, scene, ingredients) {
  if (page._disposed) return 0
  let milk = page._shelfMilkTexture
  if (!milk) {
    const canvas = await page.getCanvas('#tex-milk')
    const image = await loadCanvasImage(canvas, '/pages/kitchen/images/mat-milk.webp')
    if (page._disposed) return 0
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    // 独立保存像素，随后同一画布画“牛奶”标签时不会覆盖包装贴图。
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    milk = new THREE.DataTexture(new Uint8Array(pixels), image.width, image.height, THREE.RGBAFormat)
    milk.colorSpace = THREE.SRGBColorSpace
    milk.wrapS = milk.wrapT = THREE.RepeatWrapping
    milk.generateMipmaps = true
    milk.minFilter = THREE.LinearMipmapLinearFilter
    milk.needsUpdate = true
    page._shelfMilkTexture = milk
  }
  rebuildPackages(scene, ingredients, page.kitchenAssets)
  scene.updateMatrixWorld(true)
  // 蛋托按整组尺寸适配后，抵消父级横向缩放，避免把蛋壳压成扁片。
  const eggScale = ingredients.items.eggs.getWorldScale(new THREE.Vector3())
  for (const egg of ingredients.eggMeshes) {
    egg.scale.x = eggScale.y / eggScale.x
    egg.scale.z = eggScale.y / eggScale.z
  }
  scene.updateMatrixWorld(true)
  const kraft = page._unifiedTextures.kraft
  const milkBody = ingredients.items.milk.getObjectByName('milk_body')
  if (!milkBody.userData.bodyVertexCount) {
    milkBody.userData.bodyVertexCount = milkBody.geometry.index ? milkBody.geometry.index.count : milkBody.geometry.attributes.position.count
  }
  const previousBody = milkBody.userData.labelBounds
  const milkBounds = previousBody ? new THREE.Box3(new THREE.Vector3(...previousBody.min), new THREE.Vector3(...previousBody.max)) :
    new THREE.Box3().setFromObject(milkBody)
  milkBody.userData.labelBounds = { min: milkBounds.min.toArray(), max: milkBounds.max.toArray() }
  let count = 0
  for (const [key, group] of Object.entries(ingredients.items)) {
    const inner = ingredients.contents[key] && ingredients.contents[key].mesh
    const cap = group.userData.cap
    group.traverse(mesh => {
      if (!mesh.isMesh || mesh === inner || mesh.userData.eggRenderBatch || /^package-label-/.test(mesh.name)) return
      const m = mesh.material
      let texture = null, carton = null
      if (key === 'flour' || (key === 'eggs' && !(ingredients.eggMeshes || []).includes(mesh))) {
        texture = kraft
        m.name = 'kraft_paper'
        m.map = m.bumpMap = kraft
        m.bumpScale = 0.0012
        m.color.setHex(0xffffff)
        m.roughness = 0.90
        m.metalness = 0
      } else if (key === 'milk' && m === milkBody.material) {
        texture = milk
        carton = milkBounds
        m.name = 'milk_carton'
        m.map = milk
        m.bumpMap = null
        m.color.setHex(0xffffff)
        m.roughness = 0.82
        m.metalness = 0
      } else if (key === 'oil') {
        if (mesh === cap) {
          m.name = 'oil_cap_brass'
          m.roughness = 0.32
          m.metalness = 0.8
          m.envMapIntensity = 0.9
        } else {
          m.name = 'bottle_glass'
          m.map = m.bumpMap = null
          m.color.setHex(0xffffff)
          m.transparent = true
          m.opacity = 0.30
          m.roughness = 0.18
          m.metalness = 0
          m.depthWrite = false
          m.side = THREE.FrontSide
          m.envMapIntensity = 0.9
        }
      } else if (key === 'eggs') {
        m.roughness = 0.86
        m.metalness = 0
        texture = m.bumpMap
      }
      ingredientUV(mesh, texture, carton)
      m.needsUpdate = true
      count++
    })
    if (key === 'oil' && inner) {
      inner.material.color.setHex(0xe0b040)
      inner.material.roughness = 0.26
      inner.material.metalness = 0
    }
  }
  const cartonParts = []
  ingredients.items.milk.traverse(mesh => {
    if (mesh.isMesh && mesh !== milkBody && mesh.material === milkBody.material) cartonParts.push(mesh)
  })
  mergeShelfMeshes(milkBody, cartonParts)
  const milkCap = ingredients.items.milk.userData.cap
  if (milkCap && milkCap.children.length > 1) mergeShelfMeshes(milkCap.children[0], milkCap.children.slice(1))
  batchShelfEggs(ingredients)
  return count
}

// R2：梁/檐口专用去饱和木纹。共享的 mat-wood.webp 本身饱和度 0.841，
// 在 ACES 色调映射 + 暖光下，只调材质乘色对最终画面的影响被压缩到几乎无效
// （实测把蓝通道乘 8 倍，梁饱和度仅 0.851→0.764）。所以改为给梁/檐口单独一份去饱和贴图副本，
// 顶面、货架、面包柜等共用原贴图的物体不受影响。
// amount = 0 时返回 null，调用方回退到共享贴图。
async function loadDesaturatedWood(page, url, amount) {
  if (!(amount > 0)) return null
  const canvas = await page.getCanvas('#tex-wood-beam')
  const img = await loadCanvasImage(canvas, url)
  if (!(img.width > 0)) throw new Error('去饱和贴图尺寸无效')
  canvas.width = img.width
  canvas.height = img.height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const id = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = id.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    d[i] = r + (lum - r) * amount
    d[i + 1] = g + (lum - g) * amount
    d[i + 2] = b + (lum - b) * amount
  }
  ctx.putImageData(id, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(1, 1)
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

async function unifyMaterials(page, scene, ingredients) {
  if (ingredients) {
    if (!page._unifiedTextures) await unifyMaterials(page, scene)
    return shelfIngredientMaterials(page, scene, ingredients)
  }
  const wood = await loadTiled(page, '#tex-wood', '/pages/kitchen/images/mat-wood.webp', 1, 1)
  const kraft = await loadTiled(page, '#tex-kraft', '/pages/kitchen/images/mat-kraft.webp', 1, 1)
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping
  kraft.wrapS = kraft.wrapT = THREE.RepeatWrapping
  // 梁/檐口声明了 userData.desaturate 就用去饱和副本，否则回退共享贴图。
  // traverse 是同步的，所以先扫一遍找出最大去饱和比例，把副本加载好再进主循环。
  let desatAmount = 0
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return
    const ud = o.material.userData
    if (ud && ud.desaturate > desatAmount) desatAmount = ud.desaturate
  })
  const beamWood = desatAmount > 0
    ? await loadDesaturatedWood(page, '/pages/kitchen/images/mat-wood.webp', desatAmount)
    : null

  let textured = 0
  const ws = new THREE.Vector3()
  scene.traverse((o) => {
    if (!o.isMesh || !o.material) return
    const material = o.material
    const name = material.name || ''
    let map = null, bump = null, roughness = null
    if (name === 'kraft_paper') { map = kraft; bump = kraft; roughness = 0.92 }
    else if (name === 'warm_oak' || name === 'oak_edge' || name === 'sage_wood') {
      map = wood; bump = wood
      roughness = /^back-wall-shelf(?:-upper)?$/.test(o.name) ? 0.55 : 0.62
    }
    if (map) {
      o.getWorldScale(ws)
      const localTile = TILE / Math.max(0.0001, (ws.x + ws.y + ws.z) / 3)
      if (!o.geometry.attributes.uv) ensureBoxUV(o.geometry, localTile)
      const ud = material.userData || {}
      if (ud.desaturate > 0 && beamWood) {
        // 梁/檐口：贴图与凹凸都用去饱和副本，保留各自声明的乘色
        material.map = beamWood
        material.bumpMap = beamWood
      } else {
        material.map = map
        material.bumpMap = bump
      }
      material.bumpScale = 0.0012
      if (!ud.preserveWoodFinish) {
        material.color.setHex(0xffffff)
        material.roughness = roughness
      }
      material.metalness = 0
      material.envMapIntensity = 0.35
      material.needsUpdate = true
      textured++
    }
    if (name === 'ivory_glaze') { material.roughness = 0.28; material.envMapIntensity = 0.7; material.needsUpdate = true }
    if (name === 'bottle_glass') { material.roughness = 0.18; material.envMapIntensity = 0.9; material.needsUpdate = true }
  })
  page._unifiedTextures = { wood, kraft, beamWood }
  return textured
}

// ---------- 标签：按每个物体的包围盒贴到正面，不再写死坐标 ----------
async function attachShelfLabels(page, ingredients, THREE) {
  const STYLES = {
    flour: { text: '低筋面粉', bg: '#f7f1e3', fg: '#7a4a21' },
    sugar: { text: '细砂糖', bg: '#fbf7ee', fg: '#8a5a22' },
    milk: { text: '牛奶', bg: '#2f6fb2', fg: '#ffffff' },
    oil: { text: '玉米油', bg: '#f2c14e', fg: '#5a3a12' },
    eggs: { text: '鸡蛋', bg: '#f3e6cf', fg: '#6b4a2a' }
  }
  if (!ingredients || !ingredients.items) return 0
  // 重复接入时先移除旧标签，包围盒始终只量包装本体。
  for (const group of Object.values(ingredients.items)) {
    for (const label of group.children.filter(child => /^package-label-/.test(child.name))) {
      group.remove(label)
      label.geometry.dispose()
      if (label.material.map) label.material.map.dispose()
      label.material.dispose()
    }
  }
  await unifyMaterials(page, page.scene, ingredients)
  if (page._disposed) return 0
  let count = 0
  const box = new THREE.Box3(), size = new THREE.Vector3(), center = new THREE.Vector3()
  const front = new THREE.Vector3(), scale = new THREE.Vector3()
  for (const key of Object.keys(STYLES)) {
    const group = ingredients.items[key]
    if (!group) continue
    try {
      const style = STYLES[key]
      const canvas = await page.getCanvas('#tex-' + key)
      canvas.width = 512
      canvas.height = 256
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = style.bg
      ctx.fillRect(0, 0, 512, 256)
      ctx.strokeStyle = style.fg
      ctx.lineWidth = 8
      ctx.strokeRect(18, 18, 476, 220)
      ctx.fillStyle = style.fg
      ctx.font = 'bold 104px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (key === 'flour') {
        // 麦穗印章、双线套色与原纸底共用一张 512 × 256 标签。
        ctx.fillStyle = '#863e26'
        ctx.fillRect(28, 28, 456, 42)
        ctx.fillRect(28, 195, 456, 32)
        ctx.font = 'bold 85px sans-serif'
        ctx.fillText(style.text, 296, 136)
        ctx.strokeStyle = '#aa7129'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(79,180); ctx.lineTo(79,91); ctx.stroke()
        ctx.fillStyle = '#be8538'
        for (let i=0;i<4;i++) for (const side of [-1,1]) {
          const y=166-i*20
          ctx.beginPath()
          ctx.moveTo(79,y)
          ctx.quadraticCurveTo(79+side*21,y,79+side*25,y-22)
          ctx.quadraticCurveTo(79+side*4,y-21,79,y)
          ctx.fill()
        }
      } else ctx.fillText(style.text, 256, 134)

      const texture = new THREE.CanvasTexture(canvas)
      if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace

      // 用包围盒量出正面尺寸与位置（世界坐标），再换算回局部坐标
      group.updateMatrixWorld(true)
      const face = key === 'milk' ? group.getObjectByName('milk_body') :
        key === 'oil' ? group.getObjectByName('oil_body') : group
      const faceBounds = face && face.userData.labelBounds
      if (faceBounds) { box.min.fromArray(faceBounds.min); box.max.fromArray(faceBounds.max) }
      else box.setFromObject(face || group)
      box.getSize(size); box.getCenter(center)
      const local = group.worldToLocal(front.set(center.x, center.y, box.max.z + 0.002))
      group.getWorldScale(scale)

      const w = key === 'flour' ? size.x * .66 : Math.min(size.x * 0.45, 0.15)
      const h = w / 2
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(w / scale.x, h / scale.y),
        new THREE.MeshBasicMaterial({ map: texture, transparent: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
      )
      label.position.copy(local)
      if (key === 'flour') label.position.z = .0267
      label.name = 'package-label-' + key
      label.userData.sourceBounds = { min: box.min.toArray(), max: box.max.toArray() }
      label.userData.widthM = w
      label.userData.frontOffsetM = 0.002
      group.add(label)
      count++
    } catch (e) {
      console.warn('标签贴合失败', key, e && e.message)
    }
  }
  return count
}

module.exports = { loadWoodMaterial, loadKraftMaterial, rebuildPackages, unifyMaterials, attachShelfLabels, loadTiled }
