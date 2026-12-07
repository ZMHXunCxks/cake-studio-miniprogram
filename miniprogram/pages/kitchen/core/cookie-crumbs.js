const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { shapes, colors, roughness, scatter } = require('./cookie-crumbs-data.js')

const COOKIE_IMAGE = '/pages/kitchen/images/cookie-crumbs.webp'
const SWATCH_SIZE = 8 / 256
const CROP_MARGIN = .18

async function drawCookieAtlas(canvas, context, page) {
  const image = await loadCanvasImage(canvas, COOKIE_IMAGE)
  if (page._disposed) return false
  const width = canvas.width / 2
  const height = canvas.height / 2
  // The fruit atlas uses its upper-left tile. Composite opaque cookie caps in the lower-right tile.
  context.clearRect(width, height, width, height)
  context.fillStyle = `#${colors[0].toString(16).padStart(6, '0')}`
  context.fillRect(width, height, width, height)
  context.drawImage(image, width, height, width, height)
  context.fillStyle = '#ffffff'
  context.fillRect(width, height, width * SWATCH_SIZE, height * SWATCH_SIZE)
  return true
}

function capUV(vertex, bounds, tile) {
  const interior = 1 - 2 * CROP_MARGIN
  const x = CROP_MARGIN + interior * (vertex[0] - bounds.min.x) / (bounds.max.x - bounds.min.x)
  const z = CROP_MARGIN + interior * (vertex[2] - bounds.min.z) / (bounds.max.z - bounds.min.z)
  return [.5 + (tile % 2 + x) / 4, .5 - (Math.floor(tile / 2) + z) / 4]
}

function createCookieCrumbs(atlas) {
  const map = atlas?.userData?.cookieReady ? atlas : null
  const positions = [], uvs = [], vertexColors = []
  const swatchUV = [.5 + SWATCH_SIZE / 4, .5 - SWATCH_SIZE / 4]
  const point = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const color = new THREE.Color()
  const offset = new THREE.Vector3()

  for (const { shape: tile, scale, position, quaternion } of scatter.crumbs) {
    const { vertices, triangles } = shapes[tile]
    const bounds = new THREE.Box3().setFromPoints(vertices.map(vertex => new THREE.Vector3().fromArray(vertex)))
    offset.fromArray(position)
    rotation.fromArray(quaternion)
    for (const [a, b, c, surface, variation] of triangles) {
      const texturedCap = map && surface === 0
      color.setHex(texturedCap ? 0xffffff : colors[surface]).multiplyScalar(variation)
      for (const index of [a, b, c]) {
        const vertex = vertices[index]
        point.fromArray(vertex).multiplyScalar(scale).applyQuaternion(rotation).add(offset)
        positions.push(point.x, point.y, point.z)
        vertexColors.push(color.r, color.g, color.b)
        uvs.push(...(surface === 0 ? capUV(vertex, bounds, tile) : swatchUV))
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness, vertexColors: true }))
  mesh.name = 'cookie-crumbs'
  return mesh
}

module.exports = { createCookieCrumbs, drawCookieAtlas, cookieYaw: scatter.yaw, crumbCount: scatter.crumbs.length }
