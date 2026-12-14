const THREE = require('../libs/three.js')

function setBagPressure(bag, amount) {
  const cloth = bag.getObjectByName('bag-cloth')
  if (!cloth) return
  const geometry = cloth.geometry
  const position = geometry.attributes.position
  if (!geometry.restPositions) geometry.restPositions = position.array.slice()
  const rest = geometry.restPositions
  const pressure = THREE.MathUtils.clamp(amount, 0, 1)
  for (let i = 0; i < position.count; i++) {
    const x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]
    const along = THREE.MathUtils.clamp((y - .020) / .132, 0, 1)
    const center = Math.sin(Math.PI * along)
    const radial = 1 - pressure * .40 * center
    position.setXYZ(i, x * radial, y - pressure * .010 * center, z * radial)
  }
  position.needsUpdate = true
  geometry.computeVertexNormals()
  bag.userData.pressure = pressure
}

module.exports = { setBagPressure }
