const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

async function applyWallTexture(page, url) {
  if (!url || page._disposed || !page.walls || !page.walls.length) return false
  const loadId = (page._wallLoadId || 0) + 1
  page._wallLoadId = loadId
  page._wallTextureStatus = 'loading'
  const current = () => !page._disposed && page._wallLoadId === loadId
  let texture = null
  try {
    const canvas = await page.getCanvas('#tex-wall')
    if (!current()) return false
    const img = await loadCanvasImage(canvas, url)
    if (!current()) return false
    if (!(img.width > 0 && img.height > 0)) throw new Error('后墙图片尺寸无效')
    const scale = Math.min(1, 2048 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
    texture = new THREE.CanvasTexture(canvas)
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
    page._wallTextureStatus = 'ready'
    return true
  } catch (error) {
    if (texture) texture.dispose()
    if (current()) page._wallTextureStatus = page._wallTexture ? 'ready' : 'fallback'
    return false
  }
}

function disposeWallTexture(page) {
  page._wallLoadId = (page._wallLoadId || 0) + 1
  if (page._wallTexture) {
    page.walls[0].material.map = null
    page._wallTexture.dispose()
    page._wallTexture = null
  }
  page._wallTextureStatus = 'disposed'
}

module.exports = { applyWallTexture, disposeWallTexture }
