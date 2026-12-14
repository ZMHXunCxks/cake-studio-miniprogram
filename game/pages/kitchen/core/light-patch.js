const fixed = require('./fixed-pixels.js')
const THREE = require('../libs/three.js')

// 桌面窗光斑：程序化生成的斜向窗格光，叠加在木纹上（Additive）。
// 与 bakery-room 的 shader 光斑互补：这里保证屏幕固定视角下一定可见。
function addSunPatch(scene, y, z) {
  const w = 256, h = 128
  const px = fixed.read('sun',()=>{
    const px = new Uint8Array(w * h * 4)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const u = i / (w - 1), v = j / (h - 1)
        const s = u * 0.95 - v * 0.26
        const band = Math.max(0, 1 - Math.abs(s - 0.42) / 0.40)
        const bars = 0.64 + 0.36 * Math.max(0, Math.cos((v * 6.2 + u * 1.1) * Math.PI))
        const rim = Math.max(0, 1 - Math.abs(s - 0.42) / 0.13)
        const a = Math.min(1, band * 0.52 + rim * 0.24) * bars
        const k = (j * w + i) * 4
        px[k] = 255; px[k + 1] = 243; px[k + 2] = 212
        px[k + 3] = Math.round(a * 96)
      }
    }
    return px
  })
  const texture = new THREE.DataTexture(px, w, h, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 1.16), material)
  mesh.name = 'sun-patch'
  mesh.rotation.x = -Math.PI / 2
  mesh.position.set(0, y, z || 0)
  mesh.renderOrder = 2
  scene.add(mesh)
  return {
    mesh, texture, material,
    dispose() {
      mesh.removeFromParent()
      texture.dispose()
      material.dispose()
      mesh.geometry.dispose()
    }
  }
}

module.exports = { addSunPatch }

// 墙面左上暖光渐变：贴合参考图"左亮右暗"的窗光氛围
function addWallGlow(scene, width, height, z) {
  const w = 160, h = 96
  const px = fixed.read(width===4.4?'wall':'wall-'+width,()=>{
    const px = new Uint8Array(w * h * 4)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const u = i / (w - 1), v = j / (h - 1)
        const d = Math.hypot(u * 1.08, (1 - v) * 1.30)
        const a = Math.max(0, 1 - d * 1.12)
        const k = (j * w + i) * 4
        px[k] = 255; px[k + 1] = 222; px[k + 2] = 178
        const edgeFade = THREE.MathUtils.smoothstep(u * width, 0, 0.35)
        px[k + 3] = Math.round(Math.pow(a, 1.55) * 82 * edgeFade)
      }
    }
    return px
  })
  const texture = new THREE.DataTexture(px, w, h, THREE.RGBAFormat)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  mesh.name = 'wall-glow'
  mesh.position.set(0, height / 2, z)
  mesh.renderOrder = 1
  scene.add(mesh)
  return {
    mesh, texture, material,
    dispose() {
      mesh.removeFromParent()
      texture.dispose()
      material.dispose()
      mesh.geometry.dispose()
    }
  }
}

module.exports = { addSunPatch, addWallGlow }
