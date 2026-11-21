// 最小隔离验证：HUD 不可见到底是原生层级问题还是 WXSS 兼容问题
const THREE = require('../../libs/three.js')
const adapter = require('../../core/gl-adapter.js')

Page({
  data: {
    withTex: false,
    withBlur: false
  },

  onReady() {
    setTimeout(() => this.init(), 80)
  },

  async init() {
    try {
      adapter.patchGlobals()
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      const canvas = adapter.patchCanvas(await new Promise((resolve, reject) => {
        wx.createSelectorQuery().in(this).select('#testgl').node().exec((res) => {
          if (res && res[0] && res[0].node) resolve(res[0].node)
          else reject(new Error('no canvas'))
        })
      }))
      const gl = adapter.patchGL(canvas.getContext('webgl'))
      const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true })
      renderer.setPixelRatio(Math.min(info.pixelRatio || 2, 2))
      renderer.setSize(info.windowWidth, info.windowHeight, false)
      const scene = new THREE.Scene()
      scene.background = new THREE.Color(0x2b1d16)
      const camera = new THREE.PerspectiveCamera(60, info.windowWidth / info.windowHeight, 0.01, 10)
      camera.position.z = 2
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.8, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xf2b705 })
      )
      scene.add(mesh)
      scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 1.2))
      const loop = adapter.createLoop(canvas, () => {
        mesh.rotation.y += 0.01
        renderer.render(scene, camera)
      })
      this.stopLoop = loop
    } catch (e) {}
  },

  toggleTex() {
    this.setData({ withTex: !this.data.withTex })
  },

  toggleBlur() {
    this.setData({ withBlur: !this.data.withBlur })
  },

  onUnload() {
    if (this.stopLoop) this.stopLoop()
  }
})
