const THREE = require('../libs/three.js')

const SEGMENTS_PER_SIDE = 48
const VERTICES_PER_SEGMENT = 6
const SURFACE_OFFSET = .0007
const SHALLOW_COLOR = new THREE.Color(0x9a5e35)
const DEEP_COLOR = new THREE.Color(0x61341e)

function createTrace(cake) {
  const geometry = new THREE.BufferGeometry()
  const coordinates = new Float32Array(2 * SEGMENTS_PER_SIDE * VERTICES_PER_SEGMENT * 3)
  geometry.setAttribute('position', new THREE.BufferAttribute(coordinates, 3).setUsage(THREE.DynamicDrawUsage))
  geometry.setDrawRange(0, 0)
  const trace = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  trace.name = 'cake-cut-trace'
  trace.visible = false
  trace.frustumCulled = false
  cake.add(trace)
  return trace
}

function surfaceRadius(sponge, cakeY) {
  const { points, radiusTop } = sponge.geometry.parameters
  if (!points) return radiusTop
  const y = (cakeY - sponge.position.y) / sponge.scale.y
  for (let i = 1; i < points.length; i++) {
    const lower = points[i - 1]
    const upper = points[i]
    if (y <= upper.y && upper.y > lower.y) {
      const t = THREE.MathUtils.clamp((y - lower.y) / (upper.y - lower.y), 0, 1)
      return THREE.MathUtils.lerp(lower.x, upper.x, t)
    }
  }
  return 0
}

function edgeRadius(slice, y, halfWidth) {
  const position = slice.geometry.getAttribute('position')
  let radiusSquared = 0
  for (let i = 0; i < position.count; i++) {
    const vertexY = slice.position.y + position.getY(i) * slice.scale.y
    if (Math.abs(vertexY - y) > halfWidth) continue
    const x = position.getX(i) * slice.scale.x
    const z = position.getZ(i) * slice.scale.z
    radiusSquared = Math.max(radiusSquared, x * x + z * z)
  }
  return Math.sqrt(radiusSquared)
}

function cutFrame(page, motion, trace) {
  const { cake, SLICE_H } = page
  const surface = motion.index === 2 ? page.sponge : page.remainder
  const center = cake.getWorldPosition(new THREE.Vector3())
  const cutY = cake.worldToLocal(new THREE.Vector3(center.x, motion.cutY, center.z)).y
  const seamY = SLICE_H * motion.index
  const sideTop = SLICE_H * (motion.index + 1) - .01
  const traceY = Math.min(cutY, sideTop)
  const direction = new THREE.Vector3(1, 0, 0)
    .applyQuaternion(cake.getWorldQuaternion(new THREE.Quaternion()).invert())
  trace.rotation.y = -Math.atan2(direction.z, direction.x)
  return {
    traceY, seamY,
    radius: surfaceRadius(surface, traceY) + SURFACE_OFFSET,
    centerX: center.x,
    scaleX: cake.getWorldScale(new THREE.Vector3()).x
  }
}

function updateCutTrace(page, motion, knifeX, progress, finished = false) {
  const trace = page.cutTrace || (page.cutTrace = createTrace(page.cake))
  const frame = motion.traceFrame || (motion.traceFrame = cutFrame(page, motion, trace))
  const halfWidth = .00085 + .00155 * progress
  let radius = frame.radius
  if (finished) {
    // fitLayer can flatten a slice's bevel, so read the current vertices at the join.
    const upper = page.slices[motion.index]
    const lower = motion.index === 2 ? page.remainder : page.slices[0]
    const edge = Math.max(edgeRadius(upper, frame.seamY, halfWidth), edgeRadius(lower, frame.seamY, halfWidth))
    radius = Math.max(radius, edge + SURFACE_OFFSET)
  }
  const sweepX = finished ? radius : (knifeX - frame.centerX) / frame.scaleX
  const angle = Math.asin(THREE.MathUtils.clamp(sweepX / radius, -1, 1))
  const span = angle + Math.PI / 2
  const segments = Math.ceil(SEGMENTS_PER_SIDE * span / Math.PI)
  if (!segments) return

  const position = trace.geometry.getAttribute('position')
  let offset = 0
  // The blade sweeps horizontally. Reveal each side of the perimeter up to that X.
  for (const side of [1, -1]) {
    let lastX = -radius
    let lastZ = 0
    for (let i = 1; i <= segments; i++) {
      const theta = -Math.PI / 2 + span * i / segments
      const x = Math.sin(theta) * radius
      const z = Math.cos(theta) * radius * side
      position.setXYZ(offset++, lastX, -halfWidth, lastZ)
      position.setXYZ(offset++, x, -halfWidth, z)
      position.setXYZ(offset++, x, halfWidth, z)
      position.setXYZ(offset++, lastX, -halfWidth, lastZ)
      position.setXYZ(offset++, x, halfWidth, z)
      position.setXYZ(offset++, lastX, halfWidth, lastZ)
      lastX = x
      lastZ = z
    }
  }
  position.needsUpdate = true
  trace.geometry.setDrawRange(0, offset)
  trace.position.y = finished ? frame.seamY : frame.traceY
  trace.material.color.copy(SHALLOW_COLOR).lerp(DEEP_COLOR, progress)
  trace.visible = true
}

function hideCutTrace(trace) {
  if (!trace?.visible) return
  trace.visible = false
  trace.geometry.setDrawRange(0, 0)
}

module.exports = { updateCutTrace, hideCutTrace }
