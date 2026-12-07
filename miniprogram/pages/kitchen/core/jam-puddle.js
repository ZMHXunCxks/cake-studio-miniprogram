// 一摊草莓酱：不规则摊状网格 + 果粒与籽。
// 旧实现是压扁的球体加 13 个小球，看起来像一颗扁圆糖果；这里改成中心厚、边缘薄、
// 边缘微上翘（挂壁感）的不规则摊状，表面带果肉颗粒与籽。
// 固定种子保证每次构建结果一致（回归测试需要可复现），纯程序化、不引入贴图。
const THREE = require('../libs/three.js')

const JAM_SEED = 11
const JAM_RADIUS = .027      // 摊的基准半径 2.7cm（文档要求 2.5~3cm）
const JAM_RINGS = 5
const JAM_SEGMENTS = 18
const JAM_PULP = 5
// 整体抬高量：点放会把模型原点压到奶油面下 1.2mm（assembly.js placeFruit），
// 不抬高的话摊面几乎与奶油面齐平、会被埋住看不见。
const JAM_BASE = .0014

// 线性同余发生器：纯数值、固定种子，跨平台结果一致
function seededRandom(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// 高度剖面：中心最厚，向外按 1-t^2.4 变薄；最外圈微上翘形成挂壁，
// 上翘量要盖过该处 dome 的衰减，边缘才会真的比内一圈高。整体再抬高 JAM_BASE。
function jamHeight(t) {
  const dome = .0026 * (1 - Math.pow(t, 2.4))
  const lip = t > .8 ? (t - .8) / .2 * .0012 : 0
  return JAM_BASE + dome + lip
}

function createJamPuddle() {
  const rnd = seededRandom(JAM_SEED)
  // 轮廓扰动：每个角度一个半径系数，让摊的边缘不规则
  const lobes = []
  for (let i = 0; i < JAM_SEGMENTS; i++) lobes.push(1 + (rnd() - .5) * .32)

  const positions = [], colors = [], indices = []
  const deep = new THREE.Color(0x8E2238), body = new THREE.Color(0xB8324A), rim = new THREE.Color(0xD4565E)
  const tint = new THREE.Color()

  positions.push(0, jamHeight(0), 0)
  colors.push(deep.r, deep.g, deep.b)
  for (let ring = 1; ring <= JAM_RINGS; ring++) {
    const t = ring / JAM_RINGS
    for (let s = 0; s < JAM_SEGMENTS; s++) {
      const angle = (s / JAM_SEGMENTS) * Math.PI * 2
      const radius = JAM_RADIUS * t * lobes[s]
      positions.push(Math.cos(angle) * radius, jamHeight(t), Math.sin(angle) * radius)
      // 中心深、边缘浅：模拟酱体厚薄带来的透光差异
      tint.copy(deep).lerp(body, Math.min(1, t * 1.6)).lerp(rim, Math.max(0, t - .75) * 4)
      colors.push(tint.r, tint.g, tint.b)
    }
  }
  const at = (ring, s) => 1 + (ring - 1) * JAM_SEGMENTS + (s % JAM_SEGMENTS)
  for (let s = 0; s < JAM_SEGMENTS; s++) indices.push(0, at(1, s + 1), at(1, s))
  for (let ring = 1; ring < JAM_RINGS; ring++) {
    for (let s = 0; s < JAM_SEGMENTS; s++) {
      const a = at(ring, s), b = at(ring, s + 1), c = at(ring + 1, s), d = at(ring + 1, s + 1)
      indices.push(a, b, d, a, d, c)
    }
  }
  // 裙边：最外圈再垂直收一圈到 y=0，让摊有厚度、边缘贴着奶油面不悬空
  const skirtBase = positions.length / 3
  for (let s = 0; s < JAM_SEGMENTS; s++) {
    const angle = (s / JAM_SEGMENTS) * Math.PI * 2
    const radius = JAM_RADIUS * lobes[s]
    positions.push(Math.cos(angle) * radius, 0, Math.sin(angle) * radius)
    colors.push(deep.r, deep.g, deep.b)
  }
  const skirtAt = s => skirtBase + (s % JAM_SEGMENTS)
  for (let s = 0; s < JAM_SEGMENTS; s++) {
    const a = at(JAM_RINGS, s), b = at(JAM_RINGS, s + 1), c = skirtAt(s), d = skirtAt(s + 1)
    indices.push(a, b, d, a, d, c)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()

  const group = new THREE.Group()
  const puddle = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .38, metalness: 0
  }))
  puddle.name = 'jam-puddle'
  group.add(puddle)

  // 果粒与籽：低面数小球，固定种子散布在摊面上
  const pulpGeometry = new THREE.SphereGeometry(.0009, 4, 3)
  for (let i = 0; i < JAM_PULP; i++) {
    const angle = rnd() * Math.PI * 2
    const t = .15 + rnd() * .6
    const radius = JAM_RADIUS * t * (.9 + rnd() * .1)
    const isSeed = i % 2 === 1
    const pulp = new THREE.Mesh(pulpGeometry, new THREE.MeshStandardMaterial({
      color: isSeed ? 0xF2D6A0 : 0xE7796D, roughness: isSeed ? .5 : .62
    }))
    pulp.scale.setScalar(isSeed ? .7 : 1.15)
    pulp.position.set(Math.cos(angle) * radius, jamHeight(t) + .0002, Math.sin(angle) * radius)
    group.add(pulp)
  }
  return group
}

module.exports = { createJamPuddle, JAM_RADIUS, JAM_SEED, JAM_BASE, jamHeight }
