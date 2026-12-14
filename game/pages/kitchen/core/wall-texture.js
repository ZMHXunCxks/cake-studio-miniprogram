const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

// 用图集的原始裁切坐标算窗洞局部位置。独立采样高清图，不受 443×379 图集区域限制。
function releaseGarden(page) {
  const mesh = page._gardenPanel
  if (!mesh) return
  mesh.removeFromParent()
  mesh.material.map.dispose()
  mesh.material.dispose()
  mesh.geometry.dispose()
  page._gardenPanel = null
}

function installGarden(page, image) {
  const wall = page.walls[1]
  const shape = new THREE.Shape()
  shape.moveTo(1311,405)
  shape.lineTo(1311,194)
  shape.bezierCurveTo(1311,-17,1747,-17,1747,194)
  shape.lineTo(1747,405)
  const geo = new THREE.ShapeGeometry(shape, 64)
  const { position, uv } = geo.attributes
  const ext = new THREE.Box3().setFromBufferAttribute(wall.geometry.attributes.position).getSize(new THREE.Vector3())
  for (let i=0; i<position.count; i++) {
    const x=position.getX(i), y=position.getY(i)
    uv.setXY(i,(x-1308)/443,1-(y-30)/379)
    position.setXYZ(i,((x/2048-.5)/.4995-.5)*ext.x,((.5-y/1024)/.4995-.5)*ext.y,.001)
  }
  const map = new THREE.Texture(image)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map, toneMapped:false, side:THREE.DoubleSide}))
  mesh.name = 'garden-hd'
  mesh.matrixAutoUpdate = false
  releaseGarden(page)
  wall.add(mesh)
  page._gardenPanel = mesh
}

async function applyWallTexture(page, url) {
  if (!url || page._disposed || !page.walls || !page.walls.length) return false
  const loadId = (page._wallLoadId || 0) + 1
  page._wallLoadId = loadId
  page._wallTextureStatus = 'loading'
  const current = () => !page._disposed && page._wallLoadId === loadId
  let texture = null
  try {
    const canvas = null
    if (!current()) return false
    const [img,garden]=await Promise.all([loadCanvasImage(canvas,url),
      loadCanvasImage(canvas,'/images/garden-hd.jpg').catch(()=>loadCanvasImage(canvas,'/pages/kitchen/images/garden.jpg')).catch(()=>null)])
    if (!current()) return false
    if (!(img.width > 0 && img.height > 0)) throw new Error('后墙图片尺寸无效')
    // 原本每次进厨房都要做的像素读回与墙面合成已移到 tests/bake-wall.cjs。
    texture = new THREE.Texture(img)
    texture.needsUpdate = true
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    const material = page.walls[0].material
    const previous = material.map
    material.map = texture
    material.color.setHex(0xffffff)
    material.needsUpdate = true
    if (previous) previous.dispose()
    page._wallTexture = texture
    if (garden && garden.height >= 1024) installGarden(page, garden)
    else releaseGarden(page)
    page._wallTextureStatus = 'ready'
    return true
  } catch (error) {
    if (texture) texture.dispose()
    if (current()) page._wallTextureStatus = page._wallTexture ? 'ready' : 'fallback'
    return false
  }
}

function disposeWallTexture(page) {
  releaseGarden(page)
  page._wallLoadId = (page._wallLoadId || 0) + 1
  if (page._wallTexture) {
    page.walls[0].material.map = null
    page._wallTexture.dispose()
    page._wallTexture = null
  }
  page._wallTextureStatus = 'disposed'
}

module.exports = { applyWallTexture, disposeWallTexture }
