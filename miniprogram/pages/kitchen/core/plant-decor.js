const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

// 左上垂落绿植：参考图抠出的剪影，用 billboard 贴在墙面左侧。
async function addPlant(page) {
  try {
    const canvas = await page.getCanvas('#tex-plant')
    if (page._disposed) return null
    const img = await loadCanvasImage(canvas, '/pages/kitchen/images/reference-plant.png')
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
    const h = 1.04
    const w = h * (img.width / img.height)
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material)
    mesh.name = 'reference-plant'
    mesh.position.set(-1.26, 1.90, -1.46)
    mesh.renderOrder = 1
    page.scene.add(mesh)
    return {
      mesh, texture, material,
      dispose() {
        mesh.removeFromParent()
        texture.dispose()
        material.dispose()
        mesh.geometry.dispose()
      }
    }
  } catch (e) {
    return null
  }
}

module.exports = { addPlant }
