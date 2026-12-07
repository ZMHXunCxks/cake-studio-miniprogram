const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

// 左上垂落绿萝：上部叶丛与下部垂藤分层，共用一张透明贴图。
async function addPlant(page) {
  try {
    const canvas = await page.getCanvas('#tex-plant')
    if (page._disposed) return null
    const img = await loadCanvasImage(canvas, '/pages/kitchen/images/reference-plant-v2.webp')
    if (page._disposed) return null
    if (!(img.width > 0 && img.height > 0)) return null
    canvas.width = img.width
    canvas.height = img.height
    canvas.getContext('2d').drawImage(img, 0, 0, img.width, img.height)
    const texture = new THREE.CanvasTexture(canvas)
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false
    })
    // 透明双面平面每层只提交一次，避免两层产生四次绘制。
    material.forceSinglePass = true
    const h = 1.04
    const split = 0.60
    const upperScale = 0.92, lowerScale = 1.06
    const imageHeight = h / (split * upperScale + (1 - split) * lowerScale)
    const w = imageHeight * (img.width / img.height)
    // 分界取在稀疏藤茎处；两片绕同一藤茎接点微转，不重复整株。
    const joinU = 0.325
    const joinX = (joinU - 0.5) * w
    const joinY = h / 2 - split * imageHeight * upperScale
    const mesh = new THREE.Group()
    mesh.name = 'reference-plant'
    mesh.position.set(-1.26 * 1.18, 1.90, -1.46)
    const layers = [
      { name: 'foliage', fraction: split, vMin: 1 - split, scale: upperScale, angle: -8, z: 0.002, up: true },
      { name: 'trailing-vine', fraction: 1 - split, vMin: 0, scale: lowerScale, angle: 8, z: 0.032, up: false }
    ]
    layers.forEach((layer, index) => {
      const height = imageHeight * layer.fraction
      const geometry = new THREE.PlaneGeometry(w, height)
      geometry.translate((0.5 - joinU) * w, (layer.up ? 1 : -1) * height / 2, 0)
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) {
        uv.setY(i, layer.vMin + uv.getY(i) * layer.fraction)
      }
      const plane = new THREE.Mesh(geometry, material)
      plane.name = 'reference-plant-' + layer.name
      plane.position.set(joinX, joinY, layer.z)
      plane.rotation.y = layer.angle * Math.PI / 180
      plane.scale.setScalar(layer.scale)
      plane.renderOrder = index + 1
      mesh.add(plane)
    })
    page.scene.add(mesh)
    return {
      mesh, texture, material,
      dispose() {
        mesh.removeFromParent()
        texture.dispose()
        material.dispose()
        mesh.children.forEach(plane => plane.geometry.dispose())
      }
    }
  } catch (e) {
    return null
  }
}

module.exports = { addPlant }
