// 内壁采样的体积网格：液面升高时半径跟随碗形，底部固定，避免缩放圆柱造成悬空。
function radiusAt(profile, height) {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i]
    if (height <= b.y) return a.x + (b.x - a.x) * (height - a.y) / (b.y - a.y)
  }
  return profile[profile.length - 1].x
}

function createBowlFill(THREE, profile, level, color, roughness = .5, whipped = false) {
  const rings = []
  for (let i = 0; i <= 6; i++) rings.push({ side: true, t: i / 6 })
  const surfaceRings = whipped ? 36 : 8
  for (let i = 1; i <= surfaceRings; i++) rings.push({ side: false, t: 1 - i / surfaceRings })
  const segments = whipped ? 72 : 36, indices = []
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j, b = a + segments + 1
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(rings.length * (segments + 1) * 3), 3))
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness }))
  mesh.userData.fill = { profile, level, rings, segments, whipped }
  updateBowlFill(mesh, level, 0, 0)
  return mesh
}

function updateBowlFill(mesh, level, angle = 0, strength = 0) {
  const data = mesh.userData.fill
  if (!data) return
  data.level = level
  const outer = radiusAt(data.profile, level) - .0008
  const position = mesh.geometry.attributes.position
  const stiffness = data.whipped ? Math.max(0, Math.min(1, (level - .033) / .033)) : 0
  data.rings.forEach((ring, index) => {
    const height = ring.side ? .008 + (level - .008) * ring.t : level
    const radius = ring.side ? Math.max(0, radiusAt(data.profile, height) - .001) : outer * ring.t
    for (let j = 0; j <= data.segments; j++) {
      const theta = j / data.segments * Math.PI * 2
      const wave = ring.side ? 0 : Math.sin(theta * 3 - angle * 2 + ring.t * 8) * .0022 * strength * ring.t * (1 - ring.t)
      // Curved whisk tracks remain in the foam after the whisk is lifted.
      let ridge = 0
      if (stiffness && !ring.side) {
        const t = ring.t
        const path = 27 * t + 3 * theta + 1.1 * Math.sin(theta - t * 4)
        const crest = (1 + Math.cos(path)) * .5
        ridge = stiffness * Math.sin(t * Math.PI) * (.001 + .007 * crest * crest)
      }
      position.setXYZ(index * (data.segments + 1) + j, Math.sin(theta) * radius, height + wave + ridge, Math.cos(theta) * radius)
    }
  })
  position.needsUpdate = true
  mesh.geometry.computeVertexNormals()
  mesh.geometry.computeBoundingSphere()
}

module.exports = { createBowlFill, updateBowlFill, radiusAt }
