const { disposeScene } = require('./dispose-scene.js')
const { ART_LAYOUT, resolveArtPosition } = require('../../../core/decor-positions.js')

const { loadCanvasImage } = require('./canvas-image.js')

// The lower back wall is blank below the painted shelves. These frames also clear the ingredient shelf.
async function loadDecorTextures(page, THREE) {
  const textures = {}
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
  const { x, y } = resolveArtPosition(key, positions)
  const art = new THREE.Group()
  art.name = key
  const wood = new THREE.MeshStandardMaterial({ color: 0x96704c, roughness: .72 })
  const matte = new THREE.MeshStandardMaterial({ color: 0xf4e9d4, roughness: .9 })
  if(assets){const frame=assets.create('art_frame');frame.scale.set(width,height,1);art.add(frame)}else{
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
  art.position.set(x, y, -1.474)
  art.userData.wallBounds = { left: x - width / 2, right: x + width / 2, bottom: y - height / 2, top: y + height / 2 }
  return art
}

function decorView(THREE, key, positions = {}) {
  const art = ART_LAYOUT[key]
  if (art) {
    const { x, y } = resolveArtPosition(key, positions)
    const target = new THREE.Vector3(x, y, -1.474)
    return { target, position: target.clone().add(new THREE.Vector3(-x * .12, .12, 1.05)) }
  }
  if (key === 'cabinet') return { target: new THREE.Vector3(-1.54, .76, -.58), position: new THREE.Vector3(-1.24, 1.15, 1.55) }
  if (key === 'bunting') return { target: new THREE.Vector3(0, 2.38, -1.44), position: new THREE.Vector3(0, 1.9, .7) }
  return { target: new THREE.Vector3(0, 1.38, -1.48), position: new THREE.Vector3(.08, 1.56, 1.58) }
}

function applyDecor(THREE, group, envOn, textures = {}, assets, positions = {}) {
  disposeScene(group)
  group.clear()
  for (const key of Object.keys(ART_LAYOUT)) {
    if (envOn[key]) group.add(artFrame(THREE, key, textures[key], assets, positions))
  }
  if (!envOn.bunting && !envOn.cabinet) return
  if (envOn.bunting) {
    const bunting = new THREE.Group()
    bunting.name = 'bunting'
    group.add(bunting)
    // 彩旗在置物架上方。
    const line = new THREE.Mesh(
      new THREE.CylinderGeometry(0.002, 0.002, 1.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b452a, roughness: .8 })
    )
    line.rotation.z = Math.PI / 2
    line.position.set(0, 2.40, -1.44)
    bunting.add(line)
    const colors = [0xf2b705, 0xe07a3f, 0xffc9d4, 0x7fa8d0, 0x9fe6b0]
    for (let i = 0; i < 9; i++) {
      const flag = new THREE.Mesh(
        new THREE.ConeGeometry(0.035, 0.07, 3),
        new THREE.MeshStandardMaterial({ color: colors[i % colors.length], roughness: 0.8, side: THREE.DoubleSide })
      )
      flag.rotation.x = Math.PI
      flag.position.set(-0.72 + i * 0.18, 2.36, -1.44)
      bunting.add(flag)
    }
  }

  if (envOn.cabinet && assets) {
    const fridge = assets.create('cabinet'); fridge.position.set(-1.54,0,-.58); group.add(fridge)
  } else if (envOn.cabinet) {
    // Preserve the old purchase key so an installed cabinet becomes an installed fridge.
    const fridge = new THREE.Group()
    fridge.name = 'cabinet'
    const enamel = new THREE.MeshStandardMaterial({ color: 0xc2d8c9, roughness: .32, metalness: .12 })
    const trim = new THREE.MeshStandardMaterial({ color: 0x4f6059, roughness: .66 })
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe4dfd0, metalness: .38, roughness: .28 })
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
    fridge.position.set(-1.54, 0, -.58)
    group.add(fridge)
  }
}

module.exports = { applyDecor, artFrame, ART_LAYOUT, decorView, loadDecorTextures }
