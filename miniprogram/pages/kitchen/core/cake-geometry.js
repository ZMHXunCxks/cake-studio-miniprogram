// All sponge meshes keep the existing 30 cm diameter and 14 cm total height.
// The profile adds a soft baked crown while preserving the cutting positions.
function cakeGeometry(THREE, height, crowned = false) {
  const half = height / 2
  const profile = [
    [0, -half], [.137, -half], [.147, -half + .001],
    [.151, -half + .004], [.153, -half + .011],
    [.152, half - .009], [.150, half - .003], [.144, half]
  ]
  if (crowned) profile.push([.112, half + .004], [.067, half + .007], [0, half + .008])
  else profile.push([0, half])
  const geometry = new THREE.LatheGeometry(profile.map(([radius, y]) => new THREE.Vector2(radius, y)), 48)
  const position = geometry.attributes.position
  const uv = geometry.attributes.uv
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    if (y > half - .003 || y < -half + .003) uv.setXY(i, x / .306 + .5, z / .306 + .5)
    else uv.setXY(i, Math.atan2(x, z) / (Math.PI * 2) + .5, (y + half) / height)
  }
  uv.needsUpdate = true
  return geometry
}

function cakeSliceGeometry(THREE, height, topCrust = false) {
  const geometry = cakeGeometry(THREE, height, topCrust)
  const position = geometry.attributes.position
  const indices = geometry.index
  const crust = []
  const crumb = []
  const half = height / 2
  for (let i = 0; i < indices.count; i += 3) {
    const vertices = [indices.getX(i), indices.getX(i + 1), indices.getX(i + 2)]
    const y = vertices.reduce((sum, index) => sum + position.getY(index), 0) / 3
    const isCut = y < -half + .002 || (!topCrust && y > half - .002)
    ;(isCut ? crumb : crust).push(...vertices)
  }
  geometry.setIndex(crust.concat(crumb))
  geometry.clearGroups()
  geometry.addGroup(0, crust.length, 0)
  geometry.addGroup(crust.length, crumb.length, 1)
  return geometry
}

module.exports = { cakeGeometry, cakeSliceGeometry }
