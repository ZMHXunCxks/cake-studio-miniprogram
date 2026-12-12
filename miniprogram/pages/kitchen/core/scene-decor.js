const { disposeScene } = require('./dispose-scene.js')
const { createBreadCabinet, loadBreadCabinetMaterials } = require('./prop-bread-cabinet.js')
const { createDessertCabinet, loadDessertCabinetMaterials } = require('./prop-dessert-cabinet.js')
const { ART_LAYOUT, artTransform } = require('../../../core/decor-positions.js')

const { loadCanvasImage } = require('./canvas-image.js')

// R16 三角旗贴图：挂点被上层架板（底 2.475）与油瓶（顶 2.356）夹在中间，宽度按高度反推，保持原始比例。
const BUNTING_SPEC = Object.freeze({
  file: 'bunting.webp', pixelWidth: 768, pixelHeight: 174,
  width: 0.84, centerY: 2.38, z: -1.44
})

// DataTexture 不支持 flipY，手动翻转行序让旗尖朝下。
async function loadBuntingTexture(page, THREE) {
  try {
    const canvas = wx.createOffscreenCanvas({
      type: '2d', width: BUNTING_SPEC.pixelWidth, height: BUNTING_SPEC.pixelHeight
    })
    const image = await loadCanvasImage(canvas, '/pages/kitchen/images/' + BUNTING_SPEC.file)
    if (page._disposed) return null
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0)
    const width = canvas.width, height = canvas.height, row = width * 4
    const source = context.getImageData(0, 0, width, height).data
    const pixels = new Uint8Array(source.length)
    for (let y = 0; y < height; y++) {
      pixels.set(source.subarray(y * row, (y + 1) * row), (height - 1 - y) * row)
    }
    const map = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat)
    map.colorSpace = THREE.SRGBColorSpace
    map.generateMipmaps = true
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.needsUpdate = true
    return map
  } catch (error) {
    console.warn('三角旗贴图加载失败，保留几何旗', error.message)
    return null
  }
}

// The lower back wall is blank below the painted shelves. These frames also clear the ingredient shelf.
async function loadDecorTextures(page, THREE) {
  const textures = {}
  const breadCabinet = await loadBreadCabinetMaterials(page, THREE)
  if (breadCabinet) textures.breadCabinet = breadCabinet
  const dessertCabinet = await loadDessertCabinetMaterials(page, THREE)
  if (dessertCabinet) textures.dessertCabinet = dessertCabinet
  const bunting = await loadBuntingTexture(page, THREE)
  if (bunting) textures.bunting = bunting
  await Promise.all([
    ['wallArt', '#tex-bakery-art', '/pages/kitchen/images/bakery-art.jpg'],
    ['catCloseArt', '#tex-art-close', '/images/shop/cat-close.jpg'],
    ['catLoungeArt', '#tex-art-lounge', '/images/shop/cat-lounge.jpg'],
    ['catPhoto1Art', '#tex-cat-photo-1', '/images/shop/cat-photo-1.jpg'],
    ['catPhoto2Art', '#tex-cat-photo-2', '/images/shop/cat-photo-2.jpg'],
    ['catPhoto3Art', '#tex-cat-photo-3', '/images/shop/cat-photo-3.jpg'],
    ['plaque', '#tex-plaque', '/images/shop/birthday-label.png']
  ].map(async ([key, id, url]) => {
    try {
      const canvas = await page.getCanvas(id)
      if (page._disposed) return
      const image = await loadCanvasImage(canvas, url)
      if (page._disposed) return
      canvas.width = image.width
      canvas.height = image.height
      canvas.getContext('2d').drawImage(image, 0, 0)
      const map = new THREE.CanvasTexture(canvas)
      map.colorSpace = THREE.SRGBColorSpace
      textures[key] = map
    } catch (error) {
      console.warn('装饰图片加载失败', key, error.message)
    }
  }))
  if (page._disposed) {
    Object.values(textures).forEach(texture => texture.dispose())
    return
  }
  page.decorTextures = textures
  page.environmentLayout = null
  page.refreshDecor()
}

function artFrame(THREE, key, texture, assets, positions = {}) {
  const { width, height } = ART_LAYOUT[key]
  const pose = artTransform(key, positions)
  const art = new THREE.Group()
  art.name = key
  if(assets){const frame=assets.create('art_frame');frame.scale.set(width,height,1);art.add(frame)}else{
  const wood = new THREE.MeshStandardMaterial({ color: 0x96704c, roughness: .72 })
  const matte = new THREE.MeshStandardMaterial({ color: 0xf4e9d4, roughness: .9 })
  const back = new THREE.Mesh(new THREE.BoxGeometry(width, height, .019), wood)
  art.add(back)
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(width - .022, height - .022), matte)
  paper.position.z = .010
  art.add(paper)
  }
  if (texture) {
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(width - .052, height - .052),
      new THREE.MeshBasicMaterial({ map: texture }))
    photo.position.z = .017
    art.add(photo)
  } else if (key === 'wallArt') {
    const icon = new THREE.Mesh(new THREE.CylinderGeometry(.052, .052, .030, 20),
      new THREE.MeshStandardMaterial({ color: 0xe9adad, roughness: .65 }))
    icon.rotation.x = Math.PI / 2
    icon.position.set(0, -.025, .018)
    art.add(icon)
    const cherry = new THREE.Mesh(new THREE.SphereGeometry(.014, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xbe4750, roughness: .5 }))
    cherry.position.set(0, .017, .024)
    art.add(cherry)
  }
  art.position.fromArray(pose.position)
  art.rotation.y = pose.yaw
  art.userData.wallId = pose.wallId
  return art
}

function decorView(THREE, key, positions = {}) {
  const art = ART_LAYOUT[key]
  if (art) {
    const pose = artTransform(key, positions), target = new THREE.Vector3(...pose.position)
    const offset = pose.wallId === 'back' ? new THREE.Vector3(-target.x * .12, .12, 1.05) : new THREE.Vector3(...pose.normal).multiplyScalar(1.05).add(new THREE.Vector3(0, .12, 0))
    return { target, position: target.clone().add(offset) }
  }
  if (key === 'cabinet') return { target: new THREE.Vector3(2.335, .76, -1.243), position: new THREE.Vector3(1.75, 1.15, 0.35) }
  if (key === 'bunting') return { target: new THREE.Vector3(0, 2.38, -1.44), position: new THREE.Vector3(0, 1.9, .7) }
  return { target: new THREE.Vector3(0, 1.38, -1.48), position: new THREE.Vector3(.08, 1.56, 1.58) }
}

function applyDecor(THREE, group, envOn, textures = {}, assets, positions = {}) {
  disposeScene(group)
  group.clear()
  const breadCabinet = createBreadCabinet(THREE, textures.breadCabinet)
  group.add(breadCabinet)
  const dessertCabinet = createDessertCabinet(THREE, textures.dessertCabinet, breadCabinet)
  if (dessertCabinet) group.add(dessertCabinet)
  // 柜体和货品仅在重建陈设时定位。画框仍按触摸事件自由移动。
  for (const cabinet of [breadCabinet, dessertCabinet]) {
    if (cabinet) cabinet.traverse(node => {
      if (node.matrixAutoUpdate) node.updateMatrix()
      node.matrixAutoUpdate = false
    })
  }
  for (const key of Object.keys(ART_LAYOUT)) {
    if (envOn[key]) group.add(artFrame(THREE, key, textures[key], assets, positions))
  }
  if (!envOn.bunting && !envOn.cabinet) return
  if (envOn.bunting) {
    const bunting = new THREE.Group()
    bunting.name = 'bunting'
    group.add(bunting)
    // 彩旗在置物架上方。
    if (textures.bunting) {
      const height = BUNTING_SPEC.width * BUNTING_SPEC.pixelHeight / BUNTING_SPEC.pixelWidth
      const flags = new THREE.Mesh(
        new THREE.PlaneGeometry(BUNTING_SPEC.width, height),
        new THREE.MeshStandardMaterial({
          map: textures.bunting, transparent: true, roughness: .85, side: THREE.DoubleSide, depthWrite: false
        })
      )
      flags.name = 'bunting-flags'
      flags.position.set(0, BUNTING_SPEC.centerY, BUNTING_SPEC.z)
      bunting.add(flags)
    } else {
      const line = new THREE.Mesh(
        new THREE.CylinderGeometry(0.002, 0.002, 1.6, 6),
        new THREE.MeshStandardMaterial({ color: 0x6b452a, roughness: .8 })
      )
      line.rotation.z = Math.PI / 2
      line.position.set(0, 2.40, -1.44)
      line.scale.y = 1.18
      bunting.add(line)
    }
  }

  if (envOn.cabinet && assets) {
    const fridge = assets.create('cabinet'); fridge.position.set(2.335,0,-1.243); fridge.rotation.y = -0.45; group.add(fridge)
  } else if (envOn.cabinet) {
    // Preserve the old purchase key so an installed cabinet becomes an installed fridge.
    const fridge = new THREE.Group()
    fridge.name = 'cabinet'
    const enamel = new THREE.MeshStandardMaterial({ color: 0xf2e3c8, roughness: .34, metalness: 0 })
    const trim = new THREE.MeshStandardMaterial({ color: 0x815332, roughness: .66 })
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc5a16d, metalness: .32, roughness: .36 })
    const part = (width, height, depth, x, y, z, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
      mesh.position.set(x, y, z)
      fridge.add(mesh)
    }
    function roundedDoor(y, height) {
      const shape = new THREE.Shape()
      const w = .251, h = height / 2 - .014, r = .029
      shape.moveTo(-w + r, -h)
      shape.lineTo(w-r, -h); shape.quadraticCurveTo(w,-h,w,-h+r)
      shape.lineTo(w,h-r); shape.quadraticCurveTo(w,h,w-r,h)
      shape.lineTo(-w+r,h); shape.quadraticCurveTo(-w,h,-w,h-r)
      shape.lineTo(-w,-h+r); shape.quadraticCurveTo(-w,-h,-w+r,-h)
      const face = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
        depth: .045, bevelEnabled: true, bevelSize: .016, bevelThickness: .015, bevelSegments: 3, curveSegments: 4
      }), enamel)
      face.position.set(0,y,.237)
      fridge.add(face)
      const handleY = y < 1 ? .89 : 1.11
      for (const offset of [-.063,.063]) part(.018,.018,.031,-.193,handleY+offset,.308,chrome)
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(.010,.126,4,12),chrome)
      grip.position.set(-.193,handleY,.331)
      fridge.add(grip)
    }
    // Recess the chassis so only the enamel shell supplies the visible side faces.
    part(.502, 1.326, .444, 0, .74, -.022, trim)
    part(.53, 1.35, .47, 0, .74, -.022, enamel)
    roundedDoor(.55,.93)
    roundedDoor(1.225,.390)
    part(.077, .017, .004, .155, 1.33, .298, chrome)
    part(.49, .064, .45, 0, .032, 0, trim)
    fridge.position.set(2.335, 0, -1.243)
    fridge.rotation.y = -0.45
    group.add(fridge)
  }
}

module.exports = { applyDecor, artFrame, ART_LAYOUT, decorView, loadDecorTextures }
