const { configureRenderer } = require('./core/render-style.js')
const { loadKitchenAssets } = require('./core/kitchen-assets.js')
const THREE = require('./libs/three.js')
const adapter = require('./core/gl-adapter.js')
const { buildKitchen } = require('./core/scene-kitchen.js')
const { applyDecor, decorView, loadDecorTextures } = require('./core/scene-decor.js')
const { applyWallTexture, disposeWallTexture } = require('./core/wall-texture.js')
const { loadFruitAtlas, createFruitModel } = require('./core/fruit-models.js')
const { createDecorationModel } = require('./core/cake-decor.js')
const { disposeScene } = require('./core/dispose-scene.js')
const { CATALOG, CREAM_COLORS, getItem } = require('../../core/catalog.js')
const TAP_SLOP = 12

Page({
  data: { ready: false, error: '', renderPaused: false, canvasWidth: '100%', canvasHeight: '100%', selected: {}, options: [], environment: false, count: 0, layer: false, cream: 'white', colors: CREAM_COLORS, placed: false, viewPreset: 'front' },
  onLoad(options) {
    this._disposed = false
    this._sampleOnly = true
    const selected = getItem(options.key) || CATALOG[0]
    this.baseEnv = { ...(getApp().globalData.save?.envOn || {}) }
    this.baseArtPositions = { ...(getApp().globalData.save?.artPositions || {}) }
    this.activeEnv = { ...this.baseEnv }
    this.setData({ selected, environment: selected.cat === 'env', layer: selected.cat === 'filling', options: CATALOG.filter(item => item.cat === selected.cat) })
  },
  onReady() { this.initPreview() },
  getCanvas(id) {
    return new Promise((resolve, reject) => wx.createSelectorQuery().in(this).select(id).node().exec(result => {
      const canvas = result?.[0]?.node
      if (canvas) resolve(canvas)
      else reject(new Error('无法读取预览画布'))
    }))
  },
  async initPreview() {
    try {
      adapter.patchGlobals()
      const info = await new Promise(resolve => wx.createSelectorQuery().in(this).select('#preview-canvas').fields({ node: true, size: true, rect: true }).exec(result => resolve(result[0])))
      if (this._disposed) return
      if (!info?.node) throw new Error('无法创建预览画布')
      this.canvasRect = info
      this.width = info.width; this.height = info.height
      this.canvas = adapter.patchCanvas(info.node)
      this.gl = adapter.patchGL(this.canvas.getContext('webgl', { antialias: true, alpha: false }))
      if (!this.gl) throw new Error('当前设备无法打开 3D 预览')
      this.createRenderer()
      const assets = await loadKitchenAssets(this)
      if (this._disposed) return
      this.context = buildKitchen(THREE)
      assets.install(this.context)
      const ctx = this.context
      this.scene = ctx.scene; this.camera = ctx.camera; this.walls = ctx.walls
      this.camera.aspect = this.width / this.height
      this.camera.updateProjectionMatrix()
      ctx.cake.visible = true; ctx.pan.visible = false
      ctx.bag.visible = ctx.nozzle.visible = ctx.spatula.visible = ctx.serrated.visible = ctx.whisk.visible = false
      ctx.spongeMat.color.set(0xe0aa5e)
      this.trialGroup = new THREE.Group(); ctx.cake.add(this.trialGroup)
      this.decorGroup = new THREE.Group(); this.scene.add(this.decorGroup)
      this.raycaster = new THREE.Raycaster()
      await Promise.all([applyWallTexture(this, '/pages/kitchen/images/bakery-walls-v2.jpg'), loadFruitAtlas(this), loadDecorTextures(this, THREE)])
      if (this._disposed) return
      this.configureCake()
      this.selectProduct(this.data.selected)
      this.renderPreview()
      this.setData({ ready: true }, () => this.queueResize())
      this.startLoop()
    } catch (error) {
      if (!this._disposed) this.setData({ error: error.message })
    }
  },
  createRenderer() {
    this.webglRenderer = new THREE.WebGLRenderer({ canvas: this.canvas, context: this.gl, antialias: true, alpha: false })
    configureRenderer(this.webglRenderer)
    this.webglRenderer.setPixelRatio(Math.min((wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 1, 2))
    this.webglRenderer.setSize(this.width, this.height, false)
  },
  renderPreview() {
    if (!this.webglRenderer || !this.scene || this._disposed) return
    if (this.gl.isContextLost && this.gl.isContextLost()) {
      this.contextLost = true
      if (!this.data.renderPaused) this.setData({ renderPaused: true })
      return
    }
    if (this.contextLost) {
      adapter.disposeRenderer(this.webglRenderer)
      this.createRenderer()
      this.contextLost = false
      this.setData({ renderPaused: false })
    }
    this.context.contactShadows?.update()
    this.webglRenderer.render(this.scene, this.camera)
  },
  refreshDecor() {
    if (this.decorGroup) applyDecor(THREE, this.decorGroup, this.activeEnv, this.decorTextures, this.kitchenAssets, this.baseArtPositions)
  },
  configureCake() {
    const ctx = this.context
    const layer = this.data.layer && !this.data.environment
    ctx.slices.forEach((slice, index) => { slice.visible = !layer || index === 0 })
    ctx.fillings[0].smooth.visible = layer
    ctx.fillings[0].smooth.material.transparent = false
    ctx.fillings[0].smooth.material.alphaTest = 0
    ctx.outer.top.smooth.visible = ctx.outer.side.smooth.visible = ctx.outer.lip.visible = !layer
    ctx.outer.top.smooth.material.transparent = ctx.outer.side.smooth.material.transparent = false
    this.surface = layer ? ctx.fillings[0].smooth : ctx.outer.top.smooth
    this.surfaceHeight = layer ? ctx.SLICE_H + .004 : .143
  },
  selectProduct(item) {
    this.setData({ selected: item }, () => this.queueResize())
    if (item.cat === 'env') {
      this.activeEnv = { ...this.baseEnv }
      this.activeEnv[item.key] = true
      this.refreshDecor()
      this.setData({ placed: true })
    } else if (this._sampleOnly || !this.trialGroup.children.length) {
      this.onClear()
      this.placeAt(0, 0, true)
    }
    this.onResetView()
  },
  onSelect(e) {
    const item = getItem(e.currentTarget.dataset.key)
    if (this.data.ready && item && this.data.options.some(option => option.key === item.key)) this.selectProduct(item)
  },
  onResetView() {
    if (!this.context) return
    this.touchStart = this.touchLast = this.pinchStart = null
    this.zoom = 1
    if (this.data.environment) {
      const view = decorView(THREE, this.data.selected.key, this.baseArtPositions)
      this.orbitTarget = view.target
      const offset = view.position.clone().sub(view.target)
      this.orbitDistance = offset.length()
      this.yaw = Math.atan2(offset.x, offset.z)
      this.elevation = Math.asin(offset.y / this.orbitDistance)
    } else {
      this.yaw = 0; this.elevation = .75
    }
    this.setData({ viewPreset: 'front' })
    this.updateCamera()
    this.startLoop()
  },
  onPresetView(e) {
    if (!this.data.ready) return
    const key = e.currentTarget.dataset.view
    this.onResetView()
    if (key === 'left') this.yaw = -.55
    if (key === 'right') this.yaw = .55
    if (key === 'wide') this.zoom = 1.5
    if (key === 'top' && !this.data.environment) this.elevation = 1.48
    this.setData({ viewPreset: key })
    this.updateCamera()
  },
  onZoom(e) {
    if (!this.data.ready) return
    this.zoom = THREE.MathUtils.clamp((this.zoom || 1) * (e.currentTarget.dataset.zoom === 'in' ? .88 : 1.14), .8, 1.6)
    this.setData({ viewPreset: '' })
    this.updateCamera()
  },
  updateCamera() {
    const environment = this.data.environment
    const center = environment ? this.orbitTarget : this.context.cake.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, this.surfaceHeight * .65, 0))
    if (!center) return
    const fit = Math.max(1, (environment ? .85 : .82) / this.camera.aspect)
    const distance = (environment ? this.orbitDistance : .61) * fit * (this.zoom || 1)
    this.camera.position.copy(center).add(new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.elevation), Math.sin(this.elevation), Math.cos(this.yaw) * Math.cos(this.elevation)).multiplyScalar(distance))
    if (environment) {
      // 留在房间内、台面上方，挂画始终从正面一侧观察，不能拖到墙后。
      this.camera.position.x = THREE.MathUtils.clamp(this.camera.position.x, -2.04, 2.04)
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, .99, 2.50)
      this.camera.position.z = THREE.MathUtils.clamp(this.camera.position.z, -1.20, 2.12)
    }
    this.camera.lookAt(center); this.camera.updateMatrixWorld()
    this.renderPreview()
  },
  onToggleArt() {
    if (!this.data.ready) return
    const key = this.data.selected.key
    this.activeEnv[key] = !this.activeEnv[key]
    this.refreshDecor()
    this.setData({ placed: this.activeEnv[key] })
  },
  onLayer(e) {
    if (!this.data.ready) return
    this.onClear()
    this.setData({ layer: e.currentTarget.dataset.layer === 'yes' })
    this.configureCake(); this.placeAt(0, 0, true); this.onResetView()
  },
  onColor(e) {
    const color = CREAM_COLORS.find(item => item.key === e.currentTarget.dataset.key)
    if (!color || !this.data.ready) return
    this.setData({ cream: color.key })
    for (const surface of [this.context.outer.top.smooth, this.context.outer.side.smooth, this.context.fillings[0].smooth]) surface.material.color.set(color.value)
  },
  placeAt(x, z, sample = false) {
    if (this.trialGroup.children.length >= 16) return wx.showToast({ title: '试摆最多 16 件，可以先撤销或清空', icon: 'none' })
    const item = this.data.selected
    const radius = item.cat === 'deco' ? .028 : .016
    if (Math.hypot(x, z) + radius > .15) return wx.showToast({ title: '请点蛋糕表面放材料', icon: 'none' })
    // The centered demo item is only a preview sample; let the first real tap replace it.
    if (!sample && this._sampleOnly && this.trialGroup.children.length) this.onClear()
    if (this.trialGroup.children.some(mesh => Math.hypot(mesh.position.x - x, mesh.position.z - z) < radius + mesh.userData.trialRadius)) return wx.showToast({ title: '这里已有材料，试试旁边', icon: 'none' })
    const model = item.cat === 'deco' ? createDecorationModel(item.key, this.decorTextures?.plaque) : createFruitModel(item.key, this.fruitAtlas, this.data.layer)
    model.userData.trialRadius = radius
    model.position.set(x, this.surfaceHeight - .0012, z)
    this.trialGroup.add(model)
    this._sampleOnly = sample
    this.setData({ count: this.trialGroup.children.length })
  },
  onUndo() {
    const item = this.trialGroup?.children.slice(-1)[0]
    if (item) { this.trialGroup.remove(item); disposeScene(item) }
    this.setData({ count: this.trialGroup?.children.length || 0 })
  },
  onClear() {
    if (this.trialGroup) { disposeScene(this.trialGroup); this.trialGroup.clear() }
    this._sampleOnly = true
    this.setData({ count: 0 })
  },
  point(touch) {
    if (!touch) return null
    const rect = this.canvasRect || { left: 0, top: 0 }
    if (Number.isFinite(touch.clientX) && Number.isFinite(touch.clientY)) {
      return { x: touch.clientX - rect.left, y: touch.clientY - rect.top }
    }
    if (Number.isFinite(touch.pageX) && Number.isFinite(touch.pageY)) {
      return { x: touch.pageX - rect.left, y: touch.pageY - rect.top }
    }
    if (Number.isFinite(touch.x) && Number.isFinite(touch.y)) return { x: touch.x, y: touch.y }
    return null
  },
  touchDistance(touches) {
    const a = this.point(touches[0]), b = this.point(touches[1])
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
  },
  onTouchStart(e) {
    if (!this.data.ready || !e.touches[0]) return
    if (e.touches.length > 1) {
      this.dragged = true
      this.pinchStart = { distance: this.touchDistance(e.touches), zoom: this.zoom || 1 }
      this.touchLast = null
      return
    }
    if (this.pinchStart) return
    this.touchStart = this.touchLast = this.point(e.touches[0]); this.dragged = false
  },
  onTouchMove(e) {
    if (this.pinchStart) {
      if (e.touches.length > 1) {
        this.zoom = THREE.MathUtils.clamp(this.pinchStart.zoom * this.pinchStart.distance / this.touchDistance(e.touches), .8, 1.6)
        this.setData({ viewPreset: '' })
        this.updateCamera()
      }
      return
    }
    if (!this.touchLast || !e.touches[0]) return
    const point = this.point(e.touches[0])
    if (Math.hypot(point.x - this.touchStart.x, point.y - this.touchStart.y) > TAP_SLOP) this.dragged = true
    if (this.dragged) {
      this.yaw -= (point.x - this.touchLast.x) * .008
      if (this.data.environment) this.yaw = THREE.MathUtils.clamp(this.yaw, -.85, .85)
      this.elevation = THREE.MathUtils.clamp(this.elevation + (point.y - this.touchLast.y) * .005, this.data.environment ? -.32 : .28, this.data.environment ? .6 : 1.48)
      this.setData({ viewPreset: '' })
      this.updateCamera()
    }
    this.touchLast = point
  },
  onTouchEnd(e) {
    if (this.pinchStart) {
      if (!e.touches || !e.touches.length || e.type === 'touchcancel') this.pinchStart = null
      this.touchStart = this.touchLast = null
      return
    }
    if (!this.touchLast) return
    if (!this.data.environment && !this.dragged && e.type !== 'touchcancel') {
      this.scene.updateMatrixWorld(true)
      this.raycaster.setFromCamera(new THREE.Vector2(this.touchLast.x / this.width * 2 - 1, 1 - this.touchLast.y / this.height * 2), this.camera)
      const hit = this.raycaster.intersectObject(this.surface)[0]
      if (hit) { const p = this.context.cake.worldToLocal(hit.point.clone()); this.placeAt(p.x, p.z) }
    }
    this.touchStart = this.touchLast = null
  },
  onPhoto() { wx.previewImage({ current: this.data.selected.image, urls: [this.data.selected.image] }) },
  onBack() {
    this.onHide()
    if (getCurrentPages().length > 1) wx.navigateBack()
    else wx.redirectTo({ url: '/pages/shop/shop' })
  },
  startLoop() {
    if (!this.webglRenderer || this.stopLoop || this._disposed || this._hidden) return
    this.stopLoop = adapter.createLoop(this.canvas, () => {
      try { this.renderPreview() } catch (error) {
        if (this.stopLoop) this.stopLoop()
        this.stopLoop = null
        this.setData({ error: '预览暂时中断，点此重新加载' })
        console.error('试摆渲染失败', error)
      }
    })
  },
  onShow() { this._hidden = false; this.startLoop(); if (this.webglRenderer) this.resizeCanvas() },
  onResize() { if (this.webglRenderer) this.resizeCanvas() },
  queueResize() {
    clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => { if (!this._disposed) this.resizeCanvas() }, 60)
  },
  async resizeCanvas() {
    const info = await new Promise(resolve => wx.createSelectorQuery().in(this).select('.preview-viewport').boundingClientRect().exec(result => resolve(result[0])))
    if (this._disposed || !info || !info.width || !info.height) return
    this.canvasRect = info
    if (this.width === info.width && this.height === info.height) return
    this.width = info.width; this.height = info.height
    this.setData({ canvasWidth: info.width + 'px', canvasHeight: info.height + 'px' })
    this.webglRenderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    this.onResetView()
  },
  onRetry() {
    if (!this.webglRenderer) return wx.redirectTo({ url: '/pages/kitchen/preview?key=' + this.data.selected.key })
    this.setData({ error: '', renderPaused: false })
    this.onResetView()
  },
  onHide() { this.touchStart = this.touchLast = this.pinchStart = null; this._hidden = true; if (this.stopLoop) this.stopLoop(); this.stopLoop = null },
  onUnload() {
    this._disposed = true; this.onHide()
    clearTimeout(this.resizeTimer)
    disposeWallTexture(this)
    const disposed = this.scene ? disposeScene(this.scene, true) : new Set()
    for (const texture of [this.fruitAtlas, ...Object.values(this.decorTextures || {})]) if (texture && !disposed.has(texture)) texture.dispose()
    if (this.kitchenAssets) { this.kitchenAssets.dispose(); this.kitchenAssets = null }
    if (this.webglRenderer) adapter.disposeRenderer(this.webglRenderer)
  }
})
