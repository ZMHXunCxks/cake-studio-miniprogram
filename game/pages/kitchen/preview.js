const contact = require('./core/topping-contact.js')
const { wx, getApp, getCurrentPages, Page } = require('../../runtime/platform.js')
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
const { ART_LAYOUT, artTransform } = require('../../core/decor-positions.js')
const TRIAL_WALLS = ['left', 'back', 'right', 'front']
const TAP_SLOP = 12
Page({
  data: { ready: false, error: '', renderPaused: false, canvasWidth: '100%', canvasHeight: '100%', selected: {}, options: [], environment: false, count: 0, layer: false, cream: 'white', colors: CREAM_COLORS, placed: false, viewPreset: 'front', artMoving: false, artMovingKey: '' },
  loadBaseEnvironment(){
    const save=getApp().globalData.save
    this.baseEnv={...(save?.envOn||{})}
    this.baseArtPositions={...(save?.artPositions||{})}
    this.activeEnv={...this.baseEnv}
  },
  clearSelection(){
    clearTimeout(this.controlsTimer)
    clearTimeout(this.resizeTimer)
    this.controlsAt=0
    this.pendingControls=this.controlsTimer=this.resizeTimer=null
    this.touchStart=this.touchLast=this.pinchStart=null
    this.artDragFrame=this.artDragPoint=null
    this.ignorePinch=this.dragged=false
    this.scroll={}
    // 试摆时画框可能移动，即使正式布置没变，下一次也要恢复保存的位置。
    if(this.data.environment)this.envIdentity=null
    this.onClear()
  },
  onLoad(options) {
    this._disposed=false
    this._sampleOnly=true
    const selected=getItem(options.key)||CATALOG[0]
    this.loadBaseEnvironment()
    if(selected.cat==='env')this.activeEnv[selected.key]=true
    this.setData({selected,options:CATALOG.filter(item=>item.cat===selected.cat),
      movable:!!ART_LAYOUT[selected.key],environment:selected.cat==='env',layer:selected.cat==='filling',
      placed:selected.cat==='env',wallIndex:0,artMoving:false,artMovingKey:'',viewPreset:'front',
      cream:'white',count:0,error:'',renderPaused:false})
    if(this.prepared)this.bindProduct()
  },
  bindProduct(){
    const info=this.display.viewport(this)
    this.canvasRect=info
    this.width=info.width;this.height=info.height
    this.camera.aspect=this.width/this.height
    this.camera.updateProjectionMatrix()
    this.setData({ready:true})
    this.refreshDecor()
    this.configureCake()
    this.onColor({currentTarget:{dataset:{key:this.data.cream}}})
    if(!this.data.environment)this.placeAt(0,0,true)
    this.onResetView()
  },
  onReady(){if(!this.prepared)this.initPreview()},
  getCanvas(id) {
    return new Promise((resolve, reject) => this.layoutQuery().in(this).select(id).node().exec(result => {
      const canvas = result?.[0]?.node
      if (canvas) resolve(canvas)
      else reject(new Error('无法读取预览画布'))
    }))
  },
  async initPreview() {
    try {
      if(!this.activeEnv)this.loadBaseEnvironment()
      adapter.patchGlobals()
      const info = await new Promise(resolve => this.layoutQuery().in(this).select('#preview-canvas').fields({ node: true, size: true, rect: true }).exec(result => resolve(result[0])))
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
      this.context = buildKitchen(THREE,true)
      assets.install(this.context)
      const ctx = this.context
      this.scene = ctx.scene; this.camera = ctx.camera; this.walls = ctx.walls
      const roomReady=Promise.all([applyFloorTexture(this,THREE),applyWallTexture(this,'/pages/kitchen/images/bakery-walls-v3.jpg'),loadFruitAtlas(this)])
      // 与厨房保持同一套建模与材质：木纹/牛皮纸统一、前缘收口、货架标签、环境反射。
      this.unifiedCount = await unifyMaterials(this, ctx.scene)
      if (this._disposed) return
      addCounterFrontRoundover(THREE, ctx.scene)
      this.decorGroup = new THREE.Group(); this.scene.add(this.decorGroup)
      this.fixtures = new THREE.Group(); this.scene.add(this.fixtures)
      const decorReady=loadDecorTextures(this,THREE)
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
      this.raycaster = new THREE.Raycaster()
      await Promise.all([roomReady,decorReady])
      if (this._disposed) return
      // 与厨房同一套光照氛围：桌面窗光斑、墙面暖光、绿植。
      this.sunPatch = addSunPatch(this.scene, COUNTER_TOP + 0.006, COUNTER_Z)
      this.wallGlow = addWallGlow(this.scene, 4.4, 2.65, -1.497)
      const plant=await addPlant(this)
      if(this._disposed){plant?.dispose();return}
      this.plantDecor=plant
      this.configureCake()
      await this.display.prepareRoom(this.scene,this.camera,this)
      if(this._disposed)return
      this.prepared=true
      // 商城预备期间不占屏、不启动帧循环；用户选定商品时才设置示例。
      if(!this._hidden&&this.data.selected.key)this.bindProduct()
    } catch (error) {
      if (!this._disposed) this.setData({ error: error.message })
    }
  },
  createRenderer() {
    this.webglRenderer = this.display.renderer
    configureRenderer(this.webglRenderer)


  },
  renderPreview() {
    if (!this.webglRenderer || !this.scene || this._disposed || this._hidden) return
    if (this.gl.isContextLost && this.gl.isContextLost()) {
      this.contextLost = true
      if (!this.data.renderPaused) this.setData({ renderPaused: true })
      return
    }
    if (this.contextLost) {
      this.display.release(this)
      this.createRenderer()
      this.contextLost = false
      this.setData({ renderPaused: false })
    }
    contact.advance(this.trialGroup)
    this.context.contactShadows?.update()
    this.display.present(this)
  },
  refreshDecor() {
    if (this.decorGroup) {
      const identity=JSON.stringify([this.activeEnv,this.baseArtPositions])
      if(this.envIdentity===identity)return
      applyDecor(THREE,this.decorGroup,this.activeEnv,this.decorTextures,this.kitchenAssets,this.baseArtPositions,this.fixtures)
      this.envIdentity=identity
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
  setTrialControls(values) {
    if (!this.data.movable && !values.movable && !this.pendingControls) {
      return this.setData(values, values.selected ? () => this.queueResize() : undefined)
    }
    this.pendingControls = Object.assign(this.pendingControls || {}, values)
    const wait = (this.controlsAt || 0) + 500 - Date.now()
    if (wait <= 0 || values.movable === false) return this.flushTrialControls()
    Object.assign(this.data, values)
    if (!this.controlsTimer) this.controlsTimer = setTimeout(() => this.flushTrialControls(), wait)
  },
  flushTrialControls() {
    clearTimeout(this.controlsTimer)
    this.controlsTimer = null
    if (!this.pendingControls || this._disposed || this._hidden) return
    const values = this.pendingControls
    this.pendingControls = null
    this.controlsAt = Date.now()
    this.setData(values, values.selected ? () => this.queueResize() : undefined)
  },
  selectProduct(item) {
    if (item.cat === 'env') {
      this.artDragFrame = this.artDragPoint = null
      this.activeEnv = { ...this.baseEnv, [item.key]: true }
      if (this.data.ready || !this.data.movable) {
        this.setTrialControls({ selected: item, placed: true, movable: !!ART_LAYOUT[item.key], artMoving: false, artMovingKey: '', wallIndex: 0, viewPreset: 'front' })
      }
      this.refreshDecor()
    } else {
      this.setData({ selected: item }, () => this.queueResize())
      if (this._sampleOnly || !this.trialGroup.children.length) {
        this.onClear()
        this.placeAt(0, 0, true)
      }
    }
    this.onResetView()
  },
  onSelect(e) {
    const item = getItem(e.currentTarget.dataset.key)
    if (this.data.ready && item && this.data.options.some(option => option.key === item.key)) this.selectProduct(item)
  },
  onResetView() {
    if (!this.context) return
    this.artDragFrame = null
    this.ignorePinch = false
    this.touchStart = this.touchLast = this.pinchStart = null
    this.zoom = 1
    if (this.data.environment) {
      const key = this.data.selected.key
      const positions = this.artDragPoint ? { [key]: this.artDragPoint } : this.baseArtPositions
      const view = decorView(THREE, key, positions)
      this.orbitTarget = view.target
      const offset = view.position.clone().sub(view.target)
      this.orbitDistance = offset.length()
      this.yaw = this.wallYaw = Math.atan2(offset.x, offset.z)
      this.elevation = Math.asin(offset.y / this.orbitDistance)
    } else {
      this.yaw = 0; this.elevation = .75
    }
    if (this.data.viewPreset !== 'front') this.setTrialControls({ viewPreset: 'front' })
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
    this.setTrialControls({ viewPreset: key })
    this.updateCamera()
  },
  onZoom(e) {
    if (!this.data.ready) return
    this.zoom = THREE.MathUtils.clamp((this.zoom || 1) * (e.currentTarget.dataset.zoom === 'in' ? .88 : 1.14), .8, 1.6)
    if (this.data.viewPreset) this.setTrialControls({ viewPreset: '' })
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
    const discardDraft = !!this.artDragPoint
    this.artDragFrame = this.artDragPoint = null
    const key = this.data.selected.key
    this.activeEnv[key] = !this.activeEnv[key]
    this.refreshDecor()
    this.setTrialControls({ placed: this.activeEnv[key], artMoving: false, artMovingKey: '', wallIndex: 0 })
    if (discardDraft) this.onResetView()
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
    if(!contact.place(this.trialGroup,model,null,{surface:this.surface,layer:this.data.layer,edge:this.data.layer?.144:.157,sample})){
      disposeScene(model)
      return wx.showToast({title:'这里放不稳，试试旁边',icon:'none'})
    }
    if(sample&&item.key==='jam'){
      // 用同一笔从落下到抹开的样品展示厚薄。第一次点击仍会替换样品。
      const mesh=model.children[0]
      for(const [x,z] of [[-.024,.005],[-.014,-.009],[.018,-.008],[.031,-.015]]){
        mesh.userData.path.push(new THREE.Vector3(x,0,z))
      }
      require('./core/jam-puddle.js').spread(mesh)
    }
    this._sampleOnly = sample
    this.setData({ count: this.trialGroup.children.length })
  },
  onUndo() {
    const item = this.trialGroup?.children.slice(-1)[0]
    if (item) { contact.restore(item); this.trialGroup.remove(item); disposeScene(item) }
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
    const drag = this.artDragFrame
    const entering = drag?.edgeSpeed && drag.edgeWall !== found.wallId && this.artDragPoint?.wallId !== found.wallId
    if (drag?.edgeSpeed) drag.edgeWall = found.wallId
    if (legal(THREE, this, key, found.point, this.baseArtPositions, found.center)) return found.point
    if (!entering) return null
    const start = THREE.MathUtils.clamp(found.point.x, -1.7, 1.7)
    for (let step = 0; step <= 36; step++) {
      const offset = Math.ceil(step / 2) * (step % 2 ? -.2 : .2)
      for (const height of [found.point.y, 1.36, 2.3, .55]) {
        const candidate = { wallId: found.wallId, x: start + offset, y: height }
        if (legal(THREE, this, key, candidate, this.baseArtPositions)) return candidate
      }
    }
    return null
  },
  advanceTrialArtDrag(now = Date.now()) {
    const drag = this.artDragFrame
    if (!drag?.last || this.ignorePinch) return
    const { x, y } = drag.last
    const edge = Math.min(48, this.width * .12)
    const distance = Math.min(x, this.width - x)
    const speed = y >= 0 && y <= this.height && distance < edge
      ? Math.sign(x - this.width / 2) * THREE.MathUtils.clamp(1 - distance / edge, 0, 1) * 1.35 : 0
    if (speed && drag.edgeSpeed) {
      const elapsed = THREE.MathUtils.clamp(now - drag.panAt, 0, 50)
      this.turnTrialCamera(speed * elapsed / 1000, 0)
    }
    drag.edgeSpeed = speed
    drag.panAt = now
    this.previewTrialArtAt(speed ? { x: THREE.MathUtils.clamp(x, 0, this.width), y } : drag.last)
  },
  previewTrialArtAt(t, wall = tabAt(this, t)) {
    const key = this.data.selected.key
    const frame = this.decorGroup.getObjectByName(key)
    if (!frame) return false
    const point = wall ? across(THREE, this, key, wall, this.baseArtPositions, true)
      : slideAlongWall(this, t, frame, this.trialWallPoint) ||
        escapeOverlap(THREE, this, key, t, this.baseArtPositions, this.artDragFrame)
    if (!point) return false
    this.artDragPoint = point
    const pose = artTransform(key, { [key]: point })
    frame.position.fromArray(pose.position)
    frame.rotation.set(0, pose.yaw, 0)
    frame.userData.wallId = point.wallId
    return true
  },
  beginTrialArtDrag(t) {
    if (!this.data.movable || !this.data.placed) return false
    const key = this.data.selected.key
    const frame = this.decorGroup.getObjectByName(key)
    if (!frame) return false
    if (t) {
      this.scene.updateMatrixWorld(true)
      this.camera.updateMatrixWorld()
      this.raycaster.setFromCamera(new THREE.Vector2(t.x / this.width * 2 - 1, 1 - t.y / this.height * 2), this.camera)
      if (!this.raycaster.intersectObject(frame, true).length) return false
      this.artDragFrame = {
        frame, position: frame.position.clone(), quaternion: frame.quaternion.clone(), point: this.artDragPoint,
        view: { orbitTarget: this.orbitTarget, wallYaw: this.wallYaw, yaw: this.yaw, elevation: this.elevation },
        cameraPosition: this.camera.position.clone(), cameraRotation: this.camera.quaternion.clone()
      }
    }
    if (!this.data.artMoving) {
      const wallIndex = TRIAL_WALLS.indexOf(frame.userData.wallId) + 1
      this.setTrialControls({ artMoving: true, artMovingKey: key, wallIndex })
    }
    return true
  },
  endTrialArtDrag(cancel) {
    const saved = this.artDragFrame
    this.artDragFrame = null
    if (!saved) return
    if (cancel) {
      this.artDragPoint = saved.point
      saved.frame.position.copy(saved.position)
      saved.frame.quaternion.copy(saved.quaternion)
      saved.frame.userData.wallId = saved.point?.wallId || this.baseArtPositions[this.data.artMovingKey]?.wallId || 'back'
      Object.assign(this, saved.view)
      this.camera.position.copy(saved.cameraPosition)
      this.camera.quaternion.copy(saved.cameraRotation)
      this.camera.updateMatrixWorld()
    }
    const wallIndex = TRIAL_WALLS.indexOf(saved.frame.userData.wallId) + 1
    if (this.data.wallIndex !== wallIndex) this.setTrialControls({ wallIndex })
  },
  commitTrialArt() {
    const key = this.data.artMovingKey
    if (this.artDragPoint) this.baseArtPositions = { ...this.baseArtPositions, [key]: this.artDragPoint }
    this.artDragFrame = this.artDragPoint = null
    this.setTrialControls({ artMoving: false, artMovingKey: '' })
  },
  onWallTab(e) {
    if (!this.data.ready || !this.data.environment) return
    const index = Number(e.currentTarget.dataset.wall)
    if (!TRIAL_WALLS[index] || !this.data.movable || !this.data.placed) return wx.showToast({ title: '先选一幅挂画', icon: 'none' })
    if (this.artDragPoint?.wallId === TRIAL_WALLS[index]) return this.onResetView()
    if (!this.previewTrialArtAt(null, TRIAL_WALLS[index])) return wx.showToast({ title: '这面墙暂时放不下', icon: 'none' })
    this.setTrialControls({ artMoving: true, artMovingKey: this.data.selected.key, wallIndex: index + 1 })
  },
  onToggleArtMove() {
    if (!this.data.ready || !this.data.environment) return
    if (this.data.artMoving) this.commitTrialArt()
    else if (this.beginTrialArtDrag()) this.onResetView()
    else wx.showToast({ title: '请先摆上挂画', icon: 'none' })
  },
  turnTrialCamera(deltaYaw, deltaPitch) {
    const angles = this.camera.rotation
    if (angles.order !== 'YXZ') angles.reorder('YXZ')
    const yaw = THREE.MathUtils.euclideanModulo(angles.y - deltaYaw + Math.PI, 2 * Math.PI) - Math.PI
    const pitch = THREE.MathUtils.clamp(angles.x - deltaPitch, -.86, .60)
    this.camera.rotation.set(pitch, yaw, 0, 'YXZ')
    this.camera.updateMatrixWorld()
  },
  onTouchStart(e) {
    if (!this.data.ready || !e.touches[0]) return
    if (e.touches.length > 1) {
      if (this.artDragFrame) { this.ignorePinch = true; return }
      this.dragged = true
      this.pinchStart = { distance: this.touchDistance(e.touches), zoom: this.zoom || 1 }
      this.touchLast = null
      return
    }
    if (this.pinchStart) return
    this.touchStart = this.touchLast = this.point(e.touches[0]); this.dragged = false
    if (this.data.movable && this.touchStart) this.beginTrialArtDrag(this.touchStart)
  },
  onTouchMove(e) {
    if (this.ignorePinch || (this.artDragFrame && e.touches.length > 1)) return
    if (this.pinchStart) {
      if (e.touches.length > 1) {
        this.zoom = THREE.MathUtils.clamp(this.pinchStart.zoom * this.pinchStart.distance / this.touchDistance(e.touches), .8, 1.6)
        if (this.data.viewPreset) this.setTrialControls({ viewPreset: '' })
        this.updateCamera()
      }
      return
    }
    if (!this.touchLast || !e.touches[0]) return
    const point = this.point(e.touches[0])
    if (Math.hypot(point.x - this.touchStart.x, point.y - this.touchStart.y) > TAP_SLOP) this.dragged = true
    if (this.artDragFrame) {
      this.artDragFrame.last = point
      this.advanceTrialArtDrag()
    } else if (this.data.movable) {
      this.turnTrialCamera((point.x - this.touchLast.x) * .0045, (point.y - this.touchLast.y) * .0045)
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
      this.endTrialArtDrag(true)
      return
    }
    if (this.pinchStart) {
      if (!e.touches || !e.touches.length || e.type === 'touchcancel') this.pinchStart = null
      this.touchStart = this.touchLast = null
      return
    }
    if (!this.touchLast) return
    if (this.artDragFrame) {
      this.endTrialArtDrag(e.type === 'touchcancel')
    } else if (this.data.movable && this.dragged && this.data.viewPreset) {
      this.setTrialControls({ viewPreset: '' })
    } else if (!this.data.environment && !this.dragged && e.type !== 'touchcancel') {
      this.scene.updateMatrixWorld(true)
      // 画布坐标转为射线坐标，命中后用蛋糕局部坐标试摆。
      this.raycaster.setFromCamera(new THREE.Vector2(
        this.touchLast.x / this.width * 2 - 1,
        1 - this.touchLast.y / this.height * 2
      ), this.camera)
      const base = this.raycaster.intersectObject(this.surface)[0]
      const hit = contact.surfaceHit(this.trialGroup,this.raycaster,[this.surface],base)
      if (hit) {
        const local = this.context.cake.worldToLocal(hit.point.clone())
        this.placeAt(local.x, local.z)
      }
    }
    this.touchStart = this.touchLast = null
  },
  onPhoto() { wx.previewImage({ current: this.data.selected.image, urls: [this.data.selected.image] }) },
  onBack() {
    if (getCurrentPages().length > 1) wx.navigateBack()
    else wx.redirectTo({ url: '/pages/shop/shop' })
  },
  startLoop() {
    if (!this.prepared || !this.webglRenderer || this.stopLoop || this._disposed || this._hidden) return
    this.stopLoop = adapter.createLoop(this.canvas, () => {
      try {
        if (this.artDragFrame?.edgeSpeed) this.advanceTrialArtDrag()
        this.renderPreview()
      } catch (error) {
        if (this.stopLoop) this.stopLoop()
        this.stopLoop = null
        this.setData({ error: '预览暂时中断，点此重新加载' })
        console.error('试摆渲染失败', error)
      }
    })
  },
  onShow() {
    this._hidden = false
    if (this.pendingControls) this.setTrialControls({})
    this.startLoop()
    if (this.webglRenderer) this.resizeCanvas()
  },
  onResize() { if (this.webglRenderer) this.resizeCanvas() },
  queueResize() {
    clearTimeout(this.resizeTimer)
    this.resizeTimer = setTimeout(() => { if (!this._disposed) this.resizeCanvas() }, 60)
  },
  async resizeCanvas() {
    const info = await new Promise(resolve => this.layoutQuery().in(this).select('.preview-viewport').boundingClientRect().exec(result => resolve(result[0])))
    if (this._disposed || !info || !info.width || !info.height) return
    this.canvasRect = info
    if (this.width === info.width && this.height === info.height) return
    this.width = info.width; this.height = info.height
    this.setTrialControls({ canvasWidth: info.width + 'px', canvasHeight: info.height + 'px' })

    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    this.onResetView()
  },
  onRetry() {
    if (!this.webglRenderer) return wx.redirectTo({ url: '/pages/kitchen/preview?key=' + this.data.selected.key })
    this.setData({ error: '', renderPaused: false })
    this.onResetView()
  },
  onHide() {
    this.touchStart = this.touchLast = this.pinchStart = null
    this.endTrialArtDrag(true)
    this.ignorePinch = false
    clearTimeout(this.controlsTimer)
    this.controlsTimer = null
    this._hidden = true
    if (this.stopLoop) this.stopLoop()
    this.stopLoop = null
  },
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
    if (this.webglRenderer) this.display.release(this)
    this.prepared=false
    this.scene=this.context=this.webglRenderer=this.camera=this.trialGroup=this.decorGroup=this.fixtures=null
  }
})
