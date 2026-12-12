const { configureRenderer } = require('./core/render-style.js')
const { loadKitchenAssets } = require('./core/kitchen-assets.js')
const THREE = require('./libs/three.js')
const adapter = require('./core/gl-adapter.js')
const { buildKitchen, COUNTER_TOP, COUNTER_Z, addCounterFrontRoundover } = require('./core/scene-kitchen.js')
const { applyDecor, decorView, loadDecorTextures } = require('./core/scene-decor.js')
const { applyWallTexture, disposeWallTexture } = require('./core/wall-texture.js')
const { applyFloorTexture } = require('./core/bakery-room.js')
const { loadFruitAtlas, createFruitModel } = require('./core/fruit-models.js')
const { createDecorationModel } = require('./core/cake-decor.js')
const { disposeScene } = require('./core/dispose-scene.js')
const { addSunPatch, addWallGlow } = require('./core/light-patch.js')
const { wallPointFromTouch, slideAlongWall, tabAt, legal, across, escapeOverlap } = require('./core/wall-hit.js')
const { buildEnvironment } = require('./core/environment-map.js')
const { addPlant } = require('./core/plant-decor.js')
const { unifyMaterials, attachShelfLabels } = require('./core/material-kit.js')
const { colors: CREAM_COLORS, finishCream } = require('./core/cream-style.js')
const { CATALOG, getItem } = require('../../core/catalog.js')
const { ART_LAYOUT, artTransform, canPlaceArt } = require('../../core/decor-positions.js')
const TAP_SLOP = 12
Page({
  data: { ready: false, error: '', renderPaused: false, canvasWidth: '100%', canvasHeight: '100%', selected: {}, options: [], environment: false, count: 0, layer: false, cream: 'white', colors: CREAM_COLORS, placed: false, viewPreset: 'front', artMoving: false, artMovingKey: '' },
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
      // 与厨房保持同一套建模与材质：木纹/牛皮纸统一、前缘收口、货架标签、环境反射。
      this.unifiedCount = await unifyMaterials(this, ctx.scene)
      if (this._disposed) return
      addCounterFrontRoundover(THREE, ctx.scene)
      this.labelCount = await attachShelfLabels(this, ctx.ingredients, THREE)
      if (this._disposed) return
      if (this.webglRenderer) {
        this.envMap = buildEnvironment(this.webglRenderer)
        if (this.envMap) this.scene.environment = this.envMap
      }
      this.camera.aspect = this.width / this.height
      this.camera.updateProjectionMatrix()
      ctx.cake.visible = true; ctx.pan.visible = false
      ctx.bag.visible = ctx.nozzle.visible = ctx.spatula.visible = ctx.serrated.visible = ctx.whisk.visible = false
      // 与厨房烤熟后的材质一致，外皮贴图自带金黄色，不再叠色。
      ctx.spongeMat.color.set(ctx.cakeCrustTexture ? 0xffffff : 0xe0aa5e)
      this.trialGroup = new THREE.Group(); ctx.cake.add(this.trialGroup)
      this.decorGroup = new THREE.Group(); this.scene.add(this.decorGroup)
      this.raycaster = new THREE.Raycaster()
      await Promise.all([applyFloorTexture(this, THREE), applyWallTexture(this, '/pages/kitchen/images/bakery-walls-v3.webp'), loadFruitAtlas(this), loadDecorTextures(this, THREE)])
      if (this._disposed) return
      // 与厨房同一套光照氛围：桌面窗光斑、墙面暖光、绿植。
      this.sunPatch = addSunPatch(this.scene, COUNTER_TOP + 0.006, COUNTER_Z)
      this.wallGlow = addWallGlow(this.scene, 4.4, 2.65, -1.497)
      addPlant(this).then((plant) => {
        if (plant && !this._disposed) this.plantDecor = plant
        else if (plant) plant.dispose()
      })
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
    if (this.decorGroup) {
      applyDecor(THREE, this.decorGroup, this.activeEnv, this.decorTextures, this.kitchenAssets, this.baseArtPositions)
      this.context?.contactShadows?.setCabinet(!!this.activeEnv.cabinet)
    }
  },
  // 与厨房 assembly.js 的 fitLayer 同源：把胚片底面顶点上移 0.014 让出夹心厚度，
  // 并显示该层的接缝圆柱。绝对赋值，可反复调用。
  fitTrialLayer(sliceIndex, filled) {
    const ctx = this.context
    const slice = ctx.slices[sliceIndex]
    const pos = slice.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < 0) pos.setY(i, -ctx.SLICE_H / 2 + (filled ? .014 : 0))
    }
    pos.needsUpdate = true
    slice.geometry.computeBoundingSphere()
    ctx.fillings[sliceIndex - 1].seam.visible = filled
  },
  configureCake() {
    const ctx = this.context
    const layer = this.data.layer && !this.data.environment
    // 组装使用切片，整胚仍开启会把奶油和小料全部盖在内部。
    ctx.sponge.visible = ctx.remainder.visible = false
    // 与厨房 R27 相同的弧面采样；只初始化一次，不能用锥面代替弧面。
    if (!this.trialTopReady) {
      const geometry = new THREE.RingGeometry(0, .157, 64, 8)
      const position = geometry.attributes.position
      for (let i = 0; i < position.count; i++) {
        const radius = Math.hypot(position.getX(i), position.getY(i)) / .157
        position.setZ(i, .010 * Math.max(0, 1 - radius * radius))
      }
      geometry.computeVertexNormals()
      ;['ridge', 'smooth'].forEach((key, index) => {
        ctx.outer.top[key].geometry.dispose()
        ctx.outer.top[key].geometry = index ? geometry.clone() : geometry
      })
      this.trialTopReady = true
    }
    // 试夹心与实机 fill2Fruit 阶段同形态：两层胚 + 两层夹心，最上层胚片尚未盖上，
    // 外层抹面隐藏，材料放在第二层夹心的光滑奶油面上。
    ctx.slices.forEach((slice, index) => { slice.visible = !layer || index < 2 })
    this.fitTrialLayer(1, layer)
    ctx.fillings.forEach((filling, index) => {
      if (index > 1) return
      filling.smooth.visible = layer
      filling.smooth.material.transparent = false
      filling.smooth.material.alphaTest = 0
    })
    ctx.outer.top.smooth.visible = ctx.outer.side.smooth.visible = ctx.outer.lip.visible = !layer
    ctx.outer.top.smooth.material.transparent = ctx.outer.side.smooth.material.transparent = false
    finishCream(ctx.outer, CREAM_COLORS.find(c => c.key === this.data.cream) || CREAM_COLORS[0])
    this.surface = layer ? ctx.fillings[1].smooth : ctx.outer.top.smooth
    this.surfaceHeight = layer ? ctx.SLICE_H * 2 + .004 : .143
  },
  selectProduct(item) {
    if (this.data.artMoving) this.cancelTrialArtDrag()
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
    if (this.data.artMoving) this.cancelTrialArtDrag()
    this.touchStart = this.touchLast = this.pinchStart = null
    this.zoom = 1
    if (this.data.environment) {
      const view = decorView(THREE, this.data.selected.key, this.baseArtPositions)
      this.orbitTarget = view.target
      const offset = view.position.clone().sub(view.target)
      this.orbitDistance = offset.length()
      this.yaw = this.wallYaw = Math.atan2(offset.x, offset.z)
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
    if (key === 'left') this.yaw -= .55
    if (key === 'right') this.yaw += .55
    if (key === 'wide') this.zoom = 1.5
    if (key === 'top' && !this.data.environment) this.elevation = 1.48
    if (key === 'room') {
      // 室内完全全景：拉远并抬高，镜头仍留在屋内（updateCamera 会把环境模式机位夹在房间范围内）
      this.zoom = 1.6
      this.yaw = this.data.environment ? this.wallYaw : 0
      this.elevation = .6
    }
    this.setData({ viewPreset: key })
    this.updateCamera()
  },
  onZoom(e) {
    if (!this.data.ready) return
    this.zoom = THREE.MathUtils.clamp((this.zoom || 1) * (e.currentTarget.dataset.zoom === 'in' ? .88 : 1.14), .8, 1.6)
    this.setData({ viewPreset: '' })
    this.updateCamera()
  },
  updateCamera(draw = true) {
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
    if (draw) this.renderPreview()
  },
  onToggleArt() {
    if (!this.data.ready) return
    if (this.data.artMoving) this.cancelTrialArtDrag()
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
    finishCream(this.context.outer, color)
    for (const surface of [this.context.outer.top.smooth, this.context.outer.side.smooth, this.context.fillings[0].smooth, this.context.fillings[1].smooth]) surface.material.color.set(color.value)
  },
  placeAt(x, z, sample = false) {
    if (this.trialGroup.children.length >= 16) return wx.showToast({ title: '试摆最多 16 件，可以先撤销或清空', icon: 'none' })
    const item = this.data.selected
    // 果酱是摊状（半径 2.7cm），要能叠成一片；顶饰 .016、装饰 .028 维持不变
    const radius = item.cat === 'deco' ? .028 : (item.key === 'jam' ? .026 : .016)
    if (Math.hypot(x, z) + radius > .15) return wx.showToast({ title: '请点蛋糕表面放材料', icon: 'none' })
    // The centered demo item is only a preview sample; let the first real tap replace it.
    if (!sample && this._sampleOnly && this.trialGroup.children.length) this.onClear()
    if (this.trialGroup.children.some(mesh => Math.hypot(mesh.position.x - x, mesh.position.z - z) < radius + mesh.userData.trialRadius)) return wx.showToast({ title: '这里已有材料，试试旁边', icon: 'none' })
    const model = item.cat === 'deco' ? createDecorationModel(item.key, this.decorTextures?.plaque) : createFruitModel(item.key, this.fruitAtlas, this.data.layer)
    model.userData.trialRadius = radius
    // 与厨房 placeFruit/finishing 一样取真实表面命中点，弧面中心比边缘高。
    this.context.cake.updateMatrixWorld(true)
    const origin = this.context.cake.localToWorld(new THREE.Vector3(x, .3, z))
    const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0))
    const hit = ray.intersectObject(this.surface)[0]
    if (!hit) { disposeScene(model); return }
    const height = this.context.cake.worldToLocal(hit.point).y
    model.position.set(x, height - .0012, z)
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
  // ---------- 试摆挪画（不写存档，只改本页 baseArtPositions 副本） ----------
  // 射线求四墙交点，与厨房 decorWallPoint 共用 core/wall-hit.js；
  // 位置表只取本页副本。
  trialWallPoint(t) {
    const key = this.data.artMovingKey
    if (!key) return null
    const found = wallPointFromTouch(THREE, this, t)
    if (!found) return null
    if (!legal(THREE,this,key,found.point,this.baseArtPositions,found.center)) return null
    return found.point
  },
  previewTrialArtAt(t, draw = true) {
    const wall=tabAt(this,t)
    const point=wall ? across(THREE,this,this.data.artMovingKey,wall,this.baseArtPositions,true)
      : slideAlongWall(this,t,this.artDragFrame?.frame,this.trialWallPoint) ||
        escapeOverlap(THREE,this,this.data.artMovingKey,t,this.baseArtPositions,this.artDragFrame)
    if(point){
      const wallIndex=['left','back','right','front'].indexOf(point.wallId)+1
      if(this.data.wallIndex!==wallIndex)this.setData({wallIndex})
    }
    this.artDragPoint = point
    const frame = this.artDragFrame?.frame
    if (point && frame) {
      const pose = artTransform(this.data.artMovingKey, { [this.data.artMovingKey]: point })
      frame.position.fromArray(pose.position); frame.rotation.set(0, pose.yaw, 0)
      if (draw) this.renderPreview()
    }
    return point
  },
  beginTrialArtDrag(t,selectedOnly=false) {
    if (!this.data.environment || !this.decorGroup) return false
    this.scene.updateMatrixWorld(true); this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(new THREE.Vector2(t.x / this.width * 2 - 1, 1 - t.y / this.height * 2), this.camera)
    const frames = this.decorGroup.children.filter(o => ART_LAYOUT[o.name])
    const hit = !selectedOnly && this.raycaster.intersectObjects(frames, true)[0]
    let key = ''
    for (let node = hit?.object; node && node !== this.decorGroup; node = node.parent) {
      if (ART_LAYOUT[node.name]) { key = node.name; break }
    }
    if (!key && ART_LAYOUT[this.data.selected.key] && this.data.placed) key=this.data.selected.key
    if (!key) return false
    const frame = this.decorGroup.getObjectByName(key)
    if(!frame)return false
    this.artDragFrame={frame,position:frame.position.clone(),quaternion:frame.quaternion.clone(),
      view:{orbitTarget:this.orbitTarget,wallYaw:this.wallYaw,yaw:this.yaw,elevation:this.elevation}}
    this.artDragPoint = null
    this.artPanAt = null
    this.setData({ artMoving: true, artMovingKey: key,wallIndex:['left','back','right','front'].indexOf(this.baseArtPositions[key]?.wallId||'back')+1 })
    return true
  },
  cancelTrialArtDrag() {
    const saved = this.artDragFrame
    if (saved) {
      saved.frame.position.copy(saved.position); saved.frame.quaternion.copy(saved.quaternion)
      Object.assign(this,saved.view)
      this.updateCamera(false)
    }
    this.artDragFrame = this.artDragPoint = null
    this.artPanAt = null
    this.setData({ artMoving: false, artMovingKey: '',wallIndex:0 })
    this.renderPreview()
  },
  // 落点只写本页副本，不调 storage.setArtPosition —— 试摆不写存档。
  commitTrialArt() {
    const key = this.data.artMovingKey, point = this.artDragPoint
    if (!key || !point) { this.cancelTrialArtDrag(); return wx.showToast({ title: '请选门窗、柜架之外的墙面空白处', icon: 'none' }) }
    this.baseArtPositions = { ...this.baseArtPositions, [key]: point }
    this.artDragFrame = this.artDragPoint = null
    this.artPanAt = null
    this.setData({ artMoving: false, artMovingKey: '' })
    this.refreshDecor()
    this.renderPreview()
    wx.showToast({ title: '试摆位置已调整（未保存）', icon: 'none' })
  },
  onWallTab(e) {
    if (!this.data.ready || !this.data.environment) return
    if (!this.data.artMoving && !this.beginTrialArtDrag({x:this.width/2,y:this.height/2},true)) {
      return wx.showToast({title:'先选一幅挂画',icon:'none'})
    }
    this.previewTrialArtAt({x:(Number(e.currentTarget.dataset.wall)+.5)*this.width/4,y:-22})
  },
  advanceTrialArtDrag() {
    if (this.dragged && this.artDragLast) this.previewTrialArtAt(this.artDragLast)
  },
  onToggleArtMove() {
    if (!this.data.ready || !this.data.environment) return
    if (this.data.artMoving) this.commitTrialArt()
    else wx.showToast({ title: '点一下墙上的画开始挪位置', icon: 'none' })
  },
  onTouchStart(e) {
    if (!this.data.ready || !e.touches[0]) return
    if (e.touches.length > 1) {
      if (this.data.artMoving) { this.ignorePinch=true; return }
      this.dragged = true
      this.pinchStart = { distance: this.touchDistance(e.touches), zoom: this.zoom || 1 }
      this.touchLast = null
      return
    }
    if (this.pinchStart) return
    this.touchStart = this.touchLast = this.point(e.touches[0]); this.dragged = false
    if (this.data.environment && !this.data.artMoving) this.beginTrialArtDrag(this.touchStart)
  },
  onTouchMove(e) {
    if (this.ignorePinch || (this.data.artMoving && e.touches.length>1)) return
    if (this.pinchStart) {
      if (e.touches.length > 1) {
        this.zoom = THREE.MathUtils.clamp(this.pinchStart.zoom * this.pinchStart.distance / this.touchDistance(e.touches), .8, 1.6)
        if (this.data.viewPreset) this.setData({ viewPreset: '' })
        this.updateCamera()
      }
      return
    }
    if (!this.touchLast || !e.touches[0]) return
    const point = this.point(e.touches[0])
    if (Math.hypot(point.x - this.touchStart.x, point.y - this.touchStart.y) > TAP_SLOP) this.dragged = true
    if (this.data.artMoving) {
      // 单指平移，明确拖到墙签时才换墙。
      this.artDragLast = point
      this.advanceTrialArtDrag()
    } else if (this.dragged && !this.data.environment) {
      this.yaw -= (point.x - this.touchLast.x) * .008
      this.elevation = THREE.MathUtils.clamp(this.elevation + (point.y - this.touchLast.y) * .005, .28, 1.48)
      if (this.data.viewPreset) this.setData({ viewPreset: '' })
      this.updateCamera()
    }
    this.touchLast = point
  },
  onTouchEnd(e) {
    if(this.ignorePinch){
      if(e.touches?.length && e.type!=='touchcancel')return
      this.ignorePinch=false
      this.touchStart=this.touchLast=null
      if(e.type==='touchcancel')this.cancelTrialArtDrag()
      return
    }
    if (this.pinchStart) {
      if (!e.touches || !e.touches.length || e.type === 'touchcancel') this.pinchStart = null
      this.touchStart = this.touchLast = null
      return
    }
    if (!this.touchLast) return
    if (this.data.artMoving) {
      this.artDragLast = null
      if (e.type === 'touchcancel' || (this.dragged && !this.artDragPoint)) this.cancelTrialArtDrag()
      else if (!this.dragged) this.commitTrialArt()
      // 拖动中松手：保持挪位置模式，方便继续拖或用放大/缩小找位置
    } else if (!this.data.environment && !this.dragged && e.type !== 'touchcancel') {
      this.scene.updateMatrixWorld(true)
      // 画布坐标转为射线坐标，命中后用蛋糕局部坐标试摆。
      this.raycaster.setFromCamera(new THREE.Vector2(
        this.touchLast.x / this.width * 2 - 1,
        1 - this.touchLast.y / this.height * 2
      ), this.camera)
      const hit = this.raycaster.intersectObject(this.surface)[0]
      if (hit) {
        const local = this.context.cake.worldToLocal(hit.point.clone())
        this.placeAt(local.x, local.z)
      }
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
  onHide() { this.touchStart = this.touchLast = this.pinchStart = null; this.artDragLast = null; this._hidden = true; if (this.stopLoop) this.stopLoop(); this.stopLoop = null },
  onUnload() {
    this._disposed = true; this.onHide()
    clearTimeout(this.resizeTimer)
    disposeWallTexture(this)
    if (this.sunPatch) { this.sunPatch.dispose(); this.sunPatch = null }
    if (this.wallGlow) { this.wallGlow.dispose(); this.wallGlow = null }
    if (this.envMap) { this.envMap.dispose(); this.envMap = null }
    if (this.plantDecor) { this.plantDecor.dispose(); this.plantDecor = null }
    const disposed = this.scene ? disposeScene(this.scene, true) : new Set()
    for (const texture of [this.fruitAtlas, ...Object.values(this.decorTextures || {})]) if (texture && !disposed.has(texture)) texture.dispose()
    if (this.kitchenAssets) { this.kitchenAssets.dispose(); this.kitchenAssets = null }
    if (this.webglRenderer) adapter.disposeRenderer(this.webglRenderer)
  }
})
