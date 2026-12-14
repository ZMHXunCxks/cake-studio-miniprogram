const fixed = require('./fixed-pixels.js')
const THREE = require('../libs/three.js')

// 用一张暖色等距柱状图生成环境反射，供玻璃/陶瓷/金属使用。
// 优先使用同版 Three 的离线预滤波结果，缺失时回退到原有实时计算。
function buildEnvironment(renderer) {
  if (!THREE.PMREMGenerator || !renderer) return null
  const baked=fixed.get('reflection')
  if(baked&&THREE.REVISION==='160'){
    const pixels=new Uint16Array(baked.buffer,baked.byteOffset,baked.byteLength/2)
    const map=new THREE.DataTexture(pixels,336,256,THREE.RGBAFormat,THREE.HalfFloatType)
    map.mapping=THREE.CubeUVReflectionMapping
    map.minFilter=map.magFilter=THREE.LinearFilter
    map.colorSpace=THREE.LinearSRGBColorSpace
    map.needsUpdate=true
    return map
  }
  const w = 256, h = 128
  const px = fixed.read('env',()=>{
    const px = new Uint8Array(w * h * 4)
    for (let j = 0; j < h; j++) {
      const v = j / (h - 1)
      for (let i = 0; i < w; i++) {
        const u = i / (w - 1)
        // 左侧开一扇亮窗，其余为暖墙与深色地面，反射才有方向感
        const win = Math.max(0, 1 - Math.hypot((u - 0.18) * 1.6, (v - 0.34) * 2.2))
        let r, g, b
        if (v < 0.42) { r = 255; g = 238; b = 210 }
        else if (v < 0.58) { r = 196; g = 140; b = 96 }
        else { r = 74; g = 48; b = 32 }
        const glow = win * win * 60
        const k = (j * w + i) * 4
        px[k] = Math.min(255, r + glow)
        px[k + 1] = Math.min(255, g + glow * 0.92)
        px[k + 2] = Math.min(255, b + glow * 0.78)
        px[k + 3] = 255
      }
    }
    return px
  })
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
