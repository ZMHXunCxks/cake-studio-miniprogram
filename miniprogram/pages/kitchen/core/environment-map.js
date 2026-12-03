const THREE = require('../libs/three.js')

// 用一张暖色等距柱状图生成环境反射，供玻璃/陶瓷/金属使用。
// 成本极低（64×32 贴图 + PMREM 一次），但能显著提升器物质感。
function buildEnvironment(renderer) {
  if (!THREE.PMREMGenerator || !renderer) return null
  const w = 64, h = 32
  const px = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    const v = j / (h - 1)
    for (let i = 0; i < w; i++) {
      const u = i / (w - 1)
      const side = Math.max(0, 1 - Math.abs(u - 0.25) / 0.35) * 0.35
      let r, g, b
      if (v < 0.45) { r = 255; g = 236; b = 205 }
      else if (v < 0.62) { r = 168; g = 118; b = 80 }
      else { r = 62; g = 40; b = 28 }
      const k = (j * w + i) * 4
      px[k] = Math.min(255, r + side * 40)
      px[k + 1] = Math.min(255, g + side * 34)
      px[k + 2] = Math.min(255, b + side * 26)
      px[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(px, w, h, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.needsUpdate = true
  let envMap = null
  const pmrem = new THREE.PMREMGenerator(renderer)
  try {
    pmrem.compileEquirectangularShader()
    envMap = pmrem.fromEquirectangular(tex).texture
  } catch (e) {
    envMap = null
  } finally {
    tex.dispose()
    pmrem.dispose()
  }
  return envMap
}

module.exports = { buildEnvironment }
