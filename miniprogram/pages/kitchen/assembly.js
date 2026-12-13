// 组装工序：锯齿刀切三片 → 两层夹心（挤奶油→抹平→水果）→ 外层挤奶油 → 抹平
// 奶油分两种状态：裱花袋挤出的"条纹奶油"与抹刀抹平后的"光滑奶油"，
// 用两套蒙版同步此消彼长：抹平时条纹蒙版擦黑、光滑蒙版画白。
const THREE = require('./libs/three.js')
const { toNDC } = require('./core/touch-map.js')
const { createFruitModel } = require('./core/fruit-models.js')
const { disposeScene } = require('./core/dispose-scene.js')
const { setBagPressure } = require('./core/bag-pressure.js')
const { liftBagAboveSurface } = require('./core/bag-clearance.js')
const { updateCutTrace, hideCutTrace } = require('./core/cut-trace.js')

const PIPE_PHASES = ['fill1Pipe', 'fill2Pipe', 'coatPipe']
const SPREAD_PHASES = ['fill1Spread', 'fill2Spread', 'coatSpread']
const FRUIT_PHASES = ['fill1Fruit', 'fill2Fruit']
const { colors: CREAM_COLORS } = require('./core/cream-style.js')
const { normalizeOrder } = require('../../core/orders.js')
const { COUNTER_TOP } = require('./core/scene-kitchen.js')
const DISC_SECTORS = 8
const SIDE_SECTORS = 24
const SIDE_BANDS = 3

module.exports = {
  createFruitModel(type) {
    return createFruitModel(type, this.fruitAtlas, FRUIT_PHASES.includes(this.data.phase))
  },

  isAssemblyPhase() {
    const p = this.data.phase
    return PIPE_PHASES.indexOf(p) >= 0 || SPREAD_PHASES.indexOf(p) >= 0 || FRUIT_PHASES.indexOf(p) >= 0
  },

  // 蒙版与条纹纹理：整个组装过程复用这四张蒙版，每进入新阶段清空
  initAssembly() {
    if (!this.assemblyInit) this.assemblyInit = this.buildAssemblyTextures().catch(error => {
      this.assemblyInit = null
      throw error
    })
    return this.assemblyInit
  },

  async buildAssemblyTextures() {
    const masks = {}
    const defs = [
      ['discRidge', 256, 256],
      ['discSmooth', 256, 256],
      ['sideRidge', 512, 256],
      ['sideSmooth', 512, 256]
    ]
    const ids = defs.map(([key]) => '#tex-' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()))
    const canvases = await Promise.all(ids.concat('#tex-stripe-top', '#tex-stripe-side')
      .map(id => this.getCanvas(id)))
    if (this._disposed) return

    // CircleGeometry 只有中心和外圈，抬高中心仍是直线锥面，会被弧形顶冠穿出。
    // 增加径向采样落实原有弧面；保留半径、平面 UV 和两层奶油的高度。
    const topGeometry = new THREE.RingGeometry(0, .157, 64, 8)
    const topPosition = topGeometry.attributes.position
    for (let i = 0; i < topPosition.count; i++) {
      const radius = Math.hypot(topPosition.getX(i), topPosition.getY(i)) / .157
      topPosition.setZ(i, .010 * Math.max(0, 1 - radius * radius))
    }
    topGeometry.computeVertexNormals()
    ;['ridge', 'smooth'].forEach((key, index) => {
      this.outer.top[key].geometry.dispose()
      this.outer.top[key].geometry = index ? topGeometry.clone() : topGeometry
    })

    defs.forEach(([key, w, h], index) => {
      const canvas = canvases[index]
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, w, h)
      masks[key] = { canvas, ctx, tex: new THREE.CanvasTexture(canvas), w, h }
    })

    // 顶面上的同心纹模拟挤出的奶油。
    const topCanvas = canvases[4]
    topCanvas.width = 256
    topCanvas.height = 256
    const tc = topCanvas.getContext('2d')
    tc.fillStyle = '#ffffff'
    tc.fillRect(0, 0, 256, 256)
    tc.strokeStyle = '#eadfcf'
    tc.lineWidth = 5
    for (let r = 12; r < 190; r += 16) {
      tc.beginPath()
      tc.arc(128, 128, r, 0, Math.PI * 2)
      tc.stroke()
    }
    const topTex = new THREE.CanvasTexture(topCanvas)
    topTex.colorSpace = THREE.SRGBColorSpace

    // 侧面条纹：沿圆周一圈圈的横纹，像裱花袋绕蛋糕挤出来的
    const sideCanvas = canvases[5]
    sideCanvas.width = 512
    sideCanvas.height = 256
    const sc = sideCanvas.getContext('2d')
    sc.fillStyle = '#ffffff'
    sc.fillRect(0, 0, 512, 256)
    sc.fillStyle = '#eadfcf'
    for (let y = 0; y < 256; y += 22) sc.fillRect(0, y, 512, 6)
    const sideTex = new THREE.CanvasTexture(sideCanvas)
    sideTex.colorSpace = THREE.SRGBColorSpace

    this.fillings.forEach((f) => {
      f.ridge.material.map = topTex
      f.ridge.material.alphaMap = masks.discRidge.tex
      f.ridge.material.needsUpdate = true
      f.smooth.material.alphaMap = masks.discSmooth.tex
      f.smooth.material.needsUpdate = true
    })
    this.outer.top.ridge.material.map = topTex
    this.outer.top.ridge.material.alphaMap = masks.discRidge.tex
    this.outer.top.smooth.material.alphaMap = masks.discSmooth.tex
    this.outer.side.ridge.material.map = sideTex
    this.outer.side.ridge.material.alphaMap = masks.sideRidge.tex
    this.outer.side.smooth.material.alphaMap = masks.sideSmooth.tex
    ;[this.outer.top, this.outer.side].forEach((o) => {
      o.ridge.material.needsUpdate = true
      o.smooth.material.needsUpdate = true
    })
    this.asmMasks = masks
    this.asmReady = true
  },

  clearMask(key) {
    const mask = this.asmMasks[key]
    mask.ctx.fillStyle = '#000000'
    mask.ctx.fillRect(0, 0, mask.w, mask.h)
    mask.tex.needsUpdate = true
  },

  fillMask(key) {
    const mask = this.asmMasks[key]
    mask.ctx.fillStyle = '#ffffff'
    mask.ctx.fillRect(0, 0, mask.w, mask.h)
    mask.tex.needsUpdate = true
  },

  // ---------- 切片 ----------
  async onSliceTap() {
    if (this.data.phase !== 'slice' || this.data.cutting) return
    this.setData({cutting:true, tip:'锯齿刀沿夹层横切，退刀后移片'})
    const revision = this.workRevision
    const request = this._cutRequest = (this._cutRequest || 0) + 1
    try {
      await this.initAssembly()
      if (request !== this._cutRequest || this.workRevision !== revision || this._disposed || !this.data.cutting || this.data.phase !== 'slice') return
      const index = 2-this.data.sliceCount
      const slice=this.slices[index]
      slice.geometry.computeBoundingBox()
      const bottom=slice.geometry.boundingBox.min.y
      const seam=slice.localToWorld(new THREE.Vector3(0,bottom,0))
      // GLB 钢片上下表面离刀组原点 2 和 9 mm，切割平面取中线。
      const cutY=seam.y, seamY=this.cake.worldToLocal(seam).y
      this.cutMotion = {start:Date.now(), index, cutY, seamY, depth:-bottom*slice.getWorldScale(new THREE.Vector3()).y, originLocal:slice.position.clone()}
    } catch (err) {
      if (!this._disposed && request === this._cutRequest) this.setData({cutting:false,tip:'工具暂未就绪，请再切一次'})
    }
  },

  cancelCut() {
    this._cutRequest = (this._cutRequest || 0) + 1
    const a = this.cutMotion
    if (a) {
      const slice = this.slices[a.index]
      this.cake.add(slice); slice.position.copy(a.originLocal)
      slice.scale.set(1,1,1); slice.rotation.set(0,0,0)
    }
    if (this.data.sliceCount === 0 && this.sponge) {
      this.sponge.visible = true
      this.remainder.visible = false
      this.slices.forEach(slice => { slice.visible = false })
    } else if (this.data.sliceCount === 1) {
      this.remainder.visible = true
      this.slices[0].visible = this.slices[1].visible = false
      this.slices[2].visible = true
    }
    this.cutMotion = null
    hideCutTrace(this.cutTrace)
    if(this.serrated){this.serrated.position.copy(this.serratedHome);this.serrated.rotation.copy(this.serratedHomeRot)}
    if(this.spatula){this.spatula.position.copy(this.spatulaHome);this.spatula.rotation.copy(this.spatulaHomeRot);this.spatula.scale.set(1,1,1)}
    if(this.cutCrumbs)this.cutCrumbs.visible=false
    if(this.data.cutting)this.setData({cutting:false})
  },
  advanceCut(now) {
    const a = this.cutMotion
    if(!a)return
    const ms = Math.max(0, now-a.start), knife = this.serrated
    const ease = v => {v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)}
    const steelY=a.cutY-.0055
    const entry = new THREE.Vector3(-.17,steelY,.174)
    const exit = new THREE.Vector3(.17,steelY,.174)
    const slice = this.slices[a.index]
    // R8：切完（2050ms）只保留完整切痕，不换显隐——那时下层截面会提前暴露。
    // 移片开始（2400ms）才切换，并让上层随移开动作逐步露出下层。
    if(ms>=2050 && !a.traceDone){
      a.traceDone=true
      if(ms<2400) updateCutTrace(this, a, exit.x, 1, true)
    }
    if(ms>=2400 && !a.revealed){
      a.revealed=true
      slice.position.copy(a.originLocal);slice.rotation.z=0
      this.sponge.visible=false
      this.remainder.visible=a.index===2
      slice.visible=true
      if(a.index===1){this.slices[0].visible=true;this.slices[1].visible=true}
      a.revealAt = now
    }
    if(ms<400){
      const u=ease(ms/400);knife.position.lerpVectors(this.serratedHome,entry,u);knife.position.y+=.025*Math.sin(Math.PI*u);knife.rotation.y=this.serratedHomeRot.y*(1-u)
    }else if(ms<650){
      const u=ease((ms-400)/250);knife.position.copy(entry);knife.position.x-=.008*(1-u);knife.position.y+=.0025*(1-u);knife.rotation.y=0
    }else if(ms<2050){
      const u=(ms-650)/1400;knife.position.lerpVectors(entry,exit,ease(u));knife.position.z+=.018*Math.sin(Math.PI*10*u);knife.rotation.y=0
      updateCutTrace(this, a, knife.position.x, ease(u))
      slice.position.y=a.originLocal.y+.0014*Math.sin(Math.PI*u)
      slice.rotation.z=.0025*Math.sin(Math.PI*10*u)
      if(this.cutCrumbs){
        this.cutCrumbs.visible=true
        const positions=this.cutCrumbs.geometry.attributes.position
        for(let i=0;i<positions.count;i++){
          const age=(u*2+i*.173)%1
          positions.setXYZ(i,knife.position.x+.012*Math.sin(i*7),a.cutY-age*age*(a.cutY-COUNTER_TOP-.001),.13+.022*Math.sin(i*3)+age*.014)
        }
        positions.needsUpdate=true
      }
    }else if(ms<2400){
      slice.position.copy(a.originLocal);slice.rotation.z=0
      const u=ease((ms-2050)/350);knife.position.lerpVectors(exit,new THREE.Vector3(.23,steelY,.51),u);knife.rotation.y=0
    }else{
      hideCutTrace(this.cutTrace)
      if(!a.from){this.scene.attach(slice);a.from=slice.position.clone();a.parkQuaternion=slice.quaternion.clone()}
      const park = new THREE.Vector3(a.index===2?.34:-.34,COUNTER_TOP+a.depth+.001,.30)
      const u=ease((ms-2400)/800)
      slice.position.lerpVectors(a.from,park,u);slice.position.y+=.034*Math.sin(Math.PI*u)
      // R8：下层截面随上层移开逐步受光。刚露出时压暗（上层还挡着光），
      // 随移开距离线性提亮到原色。用材质颜色插值实现，不开实时阴影。
      const lit = Math.min(1, u * 1.35)
      this.applyRevealShade(a.index, lit)
      // attach 后欧拉角可能以 X/Z 同时为 π 表达水平朝向，单独清 Z 会把片翻面。
      slice.quaternion.copy(a.parkQuaternion)
      slice.rotateZ(ms<3200?.012*Math.sin(Math.PI*u):.0015*Math.sin((ms-3200)/200*Math.PI*2)*(1-ease((ms-3200)/200)))
      knife.position.lerpVectors(new THREE.Vector3(.23,steelY,.51),this.serratedHome,ease((ms-2400)/550));knife.rotation.y=this.serratedHomeRot.y*ease((ms-2400)/550)
      this.spatula.visible=true;this.spatula.rotation.set(0,0,0);this.spatula.scale.set(1.35,1,1.5)
      this.spatula.position.copy(slice.position).add(new THREE.Vector3(0,-a.depth-.003,.08))
      if(ms>=3200){this.spatula.position.z+=.23*ease((ms-3200)/200);this.spatula.position.y-=.009*ease((ms-3200)/200)}
      if(this.cutCrumbs)this.cutCrumbs.visible=false
    }
    if(ms<3400)return
    slice.quaternion.copy(a.parkQuaternion)
    this.cutMotion=null
    this.applyRevealShade(a.index, 1)
    knife.position.copy(this.serratedHome);knife.rotation.copy(this.serratedHomeRot)
    this.spatula.position.copy(this.spatulaHome);this.spatula.rotation.copy(this.spatulaHomeRot);this.spatula.scale.set(1,1,1)
    const done=a.index===1,phase=done?'fill1Pipe':'slice'
    this.advancePhase({cutting:false,sliceCount:this.data.sliceCount+1,phase,stages:this.buildStagesFor(phase),tip:done?'选择本层奶油，在胚面上拖动裱花袋':'第一片已放稳，可以切第二刀'})
    if(done)this.beginPipeStage(phase)
  },

  // R8：下层截面的受光过渡。lit=0 时压暗（上层还挡着光），lit=1 恢复原色。
  // 只改材质颜色，不开实时阴影、不新增灯光，draw call 不变。
  // 注意：切片/余料用的是「侧面 + 切面」材质数组（kitchen-assets 里赋的），
  // 早期版本按单个材质取 .color，切第一刀移片时就抛 TypeError、把渲染循环打断，
  // 表现为「画面暂停」。这里只压暗切面材质，并先克隆出本层专用副本，
  // 避免把正在移开的上层切面一起压暗。
  applyRevealShade(index, lit) {
    const target = index === 1 ? this.slices[0] : this.remainder
    if (!target || !target.material) return
    if (!target.userData.revealMats) {
      const list = Array.isArray(target.material) ? target.material : [target.material]
      const owned = list.map((material, i) => {
        // 下标 0 是外皮（与其他切片共享），不参与压暗；其余是切面
        if (!material || !material.color || (Array.isArray(target.material) && i === 0)) return material
        const copy = material.clone()
        copy.userData = Object.assign({}, material.userData || {})
        copy.userData.baseColor = material.color.clone()
        return copy
      })
      target.userData.revealMats = owned.filter(material => material && material.userData && material.userData.baseColor)
      target.material = Array.isArray(target.material) ? owned : owned[0]
    }
    const SHADE = .62
    const k = SHADE + (1 - SHADE) * lit
    for (const material of target.userData.revealMats) {
      const base = material.userData.baseColor
      material.color.setRGB(base.r * k, base.g * k, base.b * k)
    }
  },

  // ---------- 阶段目标 ----------
  currentTargets(phase = this.data.phase) {
    const p = phase
    if (p === 'fill1Pipe' || p === 'fill1Spread' || p === 'fill1Fruit') {
      return [{ kind: 'disc', ridge: this.fillings[0].ridge, smooth: this.fillings[0].smooth, maskR: 'discRidge', maskS: 'discSmooth' }]
    }
    if (p === 'fill2Pipe' || p === 'fill2Spread' || p === 'fill2Fruit') {
      return [{ kind: 'disc', ridge: this.fillings[1].ridge, smooth: this.fillings[1].smooth, maskR: 'discRidge', maskS: 'discSmooth' }]
    }
    return [
      { kind: 'side', ridge: this.outer.side.ridge, smooth: this.outer.side.smooth, maskR: 'sideRidge', maskS: 'sideSmooth' },
      { kind: 'disc', ridge: this.outer.top.ridge, smooth: this.outer.top.smooth, maskR: 'discRidge', maskS: 'discSmooth' }
    ]
  },

  coatForOrder(order = this.data.order) {
    const title = order?.title || ''
    const flavor = title && title !== '定制蛋糕' ? title : (order?.fillings || []).map(item => item.key).join(' ')
    const key = /巧克力|可可|chocolate/.test(flavor) ? 'noir'
      : /抹茶|matcha/.test(flavor) ? 'matcha'
      : /芒果|mango/.test(flavor) ? 'mango'
      : /莓|蜜桃|berry|peach/.test(flavor) ? 'pink'
      : /奥利奥|oreo/.test(flavor) ? 'cocoa' : 'white'
    return CREAM_COLORS.find(color => color.key === key)
  },

  beginPipeStage(phase = this.data.phase) {
    // advancePhase 淡出期间 data.phase 仍是旧层，初始化必须使用即将进入的目标。
    const targets = this.currentTargets(phase)
    this.clearMask('discRidge')
    this.clearMask('discSmooth')
    this.clearMask('sideRidge')
    this.clearMask('sideSmooth')
    targets.forEach((t) => {
      // 每个阶段重新绑定蒙版（已完成的夹心层已被固化，不受影响）
      t.ridge.material.alphaMap = this.asmMasks[t.maskR].tex
      t.smooth.material.alphaMap = this.asmMasks[t.maskS].tex
      t.ridge.material.transparent = true
      t.ridge.material.alphaTest = 0.35
      t.smooth.material.transparent = true
      t.smooth.material.alphaTest = 0.35
      t.ridge.material.needsUpdate = true
      t.smooth.material.needsUpdate = true
      t.ridge.visible = true
      t.smooth.visible = true
    })
    this.covered = {}
    this._lastSpreadUi = 0
    const creamColor = phase === 'coatPipe' ? this.coatForOrder().key : this.data.creamColor
    this.setData({ creamColor, spreadProgress: 0, appliedCream:'', reworking:false, materialNote:'', viewMode: false })
    if (phase === 'fill1Pipe' || phase === 'fill2Pipe' || phase === 'coatPipe') this.parkAssemblyBag()
  },

  parkAssemblyBag() {
    this.resetRosetteMotion(true)
    const bounds = new THREE.Box3().setFromObject(this.bag)
    this.assemblyBagOffset = bounds.getCenter(new THREE.Vector3()).sub(this.bag.position)
    this.assemblyBagRestY = this.bag.position.y + COUNTER_TOP + .001 - bounds.min.y
    this.positionAssemblyBag()
  },

  positionAssemblyBag() {
    // 闲置时平放台面；操作位沿蛋糕右侧纵放，浏览厨房时回到原收纳位。
    // 不随相机反投影到空中；拿起后仍由 paintCream 的真实落笔点控制。
    const browsing = this.data.viewMode || this.data.decorPanelOpen
    this.bag.rotation.set(0, browsing ? this.bagHomeRot.y : Math.PI / 2, 0)
    this.bag.position.set(browsing ? this.bagHome.x : .21, this.assemblyBagRestY, browsing ? this.bagHome.z : .16)
    this.bag.visible = true
  },

  assemblyHit(t) {
    const p = toNDC(t.x, t.y, this.width, this.height)
    const ndc = new THREE.Vector2(p.x, p.y)
    this.raycaster.setFromCamera(ndc, this.camera)
    const targets = this.currentTargets()
    const objects = []
    targets.forEach((tg) => { objects.push(tg.ridge, tg.smooth) })
    const hits = this.raycaster.intersectObjects(objects, false)
    if (!hits.length) return
    const hit = hits[0]
    const target = targets.find((tg) => tg.ridge === hit.object || tg.smooth === hit.object)
    if (!target) return

    return { hit, target }
  },

  assemblyTouch(t) {
    if (this.data.reworking || this.data.layerBusy || this.sliceAnims.length) return
    const result = this.assemblyHit(t)
    if (!result) return
    const { hit, target } = result
    const phase = this.data.phase
    if (FRUIT_PHASES.indexOf(phase) >= 0) return this.placeFruit(hit, target)
    const mode = PIPE_PHASES.indexOf(phase) >= 0 ? 'pipe' : 'spread'
    return this.paintCream(hit, target, mode)
  },

  paintCream(hit, target, mode) {
    if (!hit.uv || this.data.reworking) return
    if (mode === 'pipe' && !this.data.appliedCream) {
      const color = this.data.phase === 'coatPipe' ? this.coatForOrder() : CREAM_COLORS.find(c => c.key === this.data.creamColor)
      this.currentTargets().forEach(t => {
        t.smooth.material.color.set(color.value)
        t.ridge.material.color.set(color.value)
      })
      this.creamColorValue = color.value
      this.setData({creamColor: color.key, appliedCream: color.key, materialNote: '本层已挤入'+color.name})
    }

    // 每笔先更新蒙版，侧壁跨接缝时在另一端补画。
    const isSide = target.kind === 'side'
    const ridgeMask = this.asmMasks[target.maskR]
    const smoothMask = this.asmMasks[target.maskS]

    const paint = (mask, color) => {
      const x = hit.uv.x * mask.w
      const y = (1 - hit.uv.y) * mask.h
      const r = isSide ? 26 : 22
      mask.ctx.fillStyle = color
      mask.ctx.beginPath()
      mask.ctx.arc(x, y, r, 0, Math.PI * 2)
      mask.ctx.fill()
      if (isSide) {
        if (x < r) {
          mask.ctx.beginPath(); mask.ctx.arc(x + mask.w, y, r, 0, Math.PI * 2); mask.ctx.fill()
        }
        if (x > mask.w - r) {
          mask.ctx.beginPath(); mask.ctx.arc(x - mask.w, y, r, 0, Math.PI * 2); mask.ctx.fill()
        }
      }
      mask.tex.needsUpdate = true
    }

    if (mode === 'pipe') {
      paint(ridgeMask, '#ffffff')
    } else {
      // 抹平：条纹擦掉、光滑补上，同一笔同时更新两张蒙版
      paint(ridgeMask, '#000000')
      paint(smoothMask, '#ffffff')
    }

    // 工具姿态：裱花袋嘴指向涂抹点；抹刀顶面平贴、侧面直立
    const point = hit.point
    const center = new THREE.Vector3()
    this.cake.getWorldPosition(center)
    if (mode === 'pipe') {
      const up = isSide
        ? new THREE.Vector3(point.x - center.x, 0, point.z - center.z).normalize()
        : new THREE.Vector3(0, 1, 0)
      const now = Date.now()
      if (!this.creamStroke) this.creamStroke = { start: now }
      this.creamStroke.lastPaint = now
      this.creamStroke.point = point.clone()
      this.creamStroke.normal = up
      this.creamStroke.release = null
      this.bag.visible = true
      this.bag.position.copy(point).addScaledVector(up, .017)
      const dir = point.clone().sub(this.bag.position).normalize()
      // 袋嘴在局部 -X，让它对准涂抹点
      this.bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir)
    } else {
      const yaw = Math.atan2(point.x - center.x, point.z - center.z)
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      const qTilt = new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(1, 0, 0),
        isSide ? -Math.PI / 2 : 0  // 侧面直立且手柄朝上，顶面平贴
      )
      this.spatula.quaternion.copy(qYaw).multiply(qTilt)
      // 抹刀贴表面但不能穿模：侧面沿外法线让出刀身厚度，顶面微微抬起
      if (isSide) {
        const outward = new THREE.Vector3(point.x - center.x, 0, point.z - center.z).normalize()
        this.spatula.position.copy(point).addScaledVector(outward, 0.03)
      } else {
        this.spatula.position.copy(point)
        this.spatula.position.y += 0.006
      }
    }

    // 每个覆盖格只计一次。重置或换层后按对象身份重建计数。
    let cell
    if (isSide) {
      const sector = Math.floor(hit.uv.x * SIDE_SECTORS) % SIDE_SECTORS
      const band = Math.min(SIDE_BANDS - 1, Math.floor(hit.uv.y * SIDE_BANDS))
      cell = 's' + sector + '_' + band
    } else {
      const dx = hit.uv.x - 0.5
      const dy = hit.uv.y - 0.5
      const ring = Math.sqrt(dx * dx + dy * dy) < 0.354 ? 0 : 1
      const sector = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * DISC_SECTORS) % DISC_SECTORS
      cell = 'd' + ring + '_' + sector
    }

    let meter = this._coverage
    if (!meter || meter.cells !== this.covered || meter.phase !== this.data.phase) {
      meter = this._coverage = { cells: this.covered, phase: this.data.phase, d: 0, s: 0 }
      for (const k of Object.keys(this.covered)) meter[k[0]]++
    }
    if (!this.covered[cell]) {
      this.covered[cell] = true
      meter[cell[0]]++
    }
    const discCoverage = meter.d / (DISC_SECTORS * 2)
    const sideCoverage = meter.s / (SIDE_SECTORS * SIDE_BANDS)
    // 外层按可见面积分配权重；两层夹心仍只统计顶面。
    const coverage = this.data.phase.indexOf('coat') === 0
      ? discCoverage * .45 + sideCoverage * .55
      : discCoverage

    // 实际覆盖率立即生效。界面最多每半秒刷新一次，停笔后由渲染循环补齐末值。
    const percent = coverage * 100
    const progress = meter.progress = Math.min(100, this.data.phase === 'coatPipe' ? Math.floor(percent) : Math.round(percent))
    const now = Date.now()
    meter.pending = progress !== this.data.spreadProgress
    if (meter.pending && now - (this._lastSpreadUi || 0) >= 500) {
      this._lastSpreadUi = now
      meter.pending = false
      this.setData({ spreadProgress: progress })
    }
  },

  advanceCreamStroke(now) {
    const stroke = this.creamStroke
    if (!stroke) return
    if (this.data.viewMode || this.data.decorPanelOpen) return this.parkAssemblyBag()
    const active = this.gesture && this.gesture.kind === 'paint' && !this.data.viewMode
    if (!active && !stroke.release && now - stroke.lastPaint > 120) stroke.release = now
    const release = stroke.release ? Math.min(1, (now - stroke.release) / 180) : 0
    const rhythm = .52 + .48 * Math.sin((now - stroke.start) / 520 * Math.PI * 2)
    setBagPressure(this.bag, Math.max(.15, rhythm) * (1 - release))
    this.bag.position.copy(stroke.point).addScaledVector(stroke.normal, .017 + release * .08)
    // N5 净空保险：袋身任何部分都不得进入奶油面（正常姿态下不会触发）
    liftBagAboveSurface(this.bag, stroke.point, stroke.normal)
    if (release === 1) {
      this.creamStroke = null
      if (this.data.phase === 'fill1Pipe' || this.data.phase === 'fill2Pipe' || this.data.phase === 'coatPipe') this.parkAssemblyBag()
      else this.bag.visible = false
    }
  },

  advanceLayers(now) {
    if (this.assemblyBagOffset && !this.creamStroke && (this.data.phase === 'fill1Pipe' || this.data.phase === 'fill2Pipe' || this.data.phase === 'coatPipe')) this.positionAssemblyBag()
    for (let i = this.sliceAnims.length - 1; i >= 0; i--) {
      const animation = this.sliceAnims[i]
      const progress = Math.min(1, Math.max(0, (now - animation.start) / 540))
      const ease = progress * progress * (3 - 2 * progress)
      animation.mesh.position.lerpVectors(animation.from, animation.target, ease)
      animation.mesh.position.y += .045 * Math.sin(progress * Math.PI)
      if (progress === 1) {
        animation.mesh.position.copy(animation.target)
        this.sliceAnims.splice(i, 1)
      }
    }
    if (this.data.layerBusy && !this.sliceAnims.length) {
      this.setData({ layerBusy: false, tip: '蛋糕片已放稳，现在在胚面拖动裱花袋挤奶油' })
    }
  },

  onPipeDone() {
    if (PIPE_PHASES.indexOf(this.data.phase) < 0 || this.data.reworking || this.data.layerBusy) return
    const meter = this._coverage
    const isCoat = this.data.phase === 'coatPipe'
    const actual = meter && meter.cells === this.covered && meter.phase === this.data.phase
      ? meter.progress : (isCoat ? 0 : this.data.spreadProgress)
    if (actual < 80) {
      wx.showToast({ title: '奶油还没挤满，覆盖到 80% 再抹平', icon: 'none' })
      return
    }
    if (isCoat) {
      this.fillMask('discRidge')
      this.fillMask('sideRidge')
    }
    const next = this.data.phase.replace('Pipe', 'Spread')
    this.creamLayers = this.creamLayers || {}
    this.creamLayers[next.replace('Spread','')] = this.data.appliedCream
    this.covered = {}
    // 挤完奶油就把裱花袋放回案板，抹平是抹刀的工作
    this.resetRosetteMotion(false)
    this.advancePhase({
      phase: next,
      spreadProgress: 0,
      tip: '现在拿抹刀抹平：顶面平贴、侧面直立，把纹路抹掉',
      stages: this.buildStagesFor(next)
    })
  },

  onSpreadDone() {
    if (SPREAD_PHASES.indexOf(this.data.phase) < 0) return
    const meter = this._coverage
    const coverage = meter && meter.cells === this.covered && meter.phase === this.data.phase
      ? meter.progress : this.data.spreadProgress
    if (coverage < 85) {
      wx.showToast({ title: '还没抹匀，覆盖到 85% 才算抹平', icon: 'none' })
      return
    }
    const phase = this.data.phase
    if (phase === 'coatSpread') {
      // 外层收尾：全部转为光滑奶油
      this.styleCream(CREAM_COLORS.find(c => c.key === this.creamLayers.coat) || CREAM_COLORS[0])
      this.fillMask('discSmooth')
      this.fillMask('sideSmooth')
      this.clearMask('discRidge')
      this.clearMask('sideRidge')
      this.resetRosetteMotion(false)
      this.spatula.position.copy(this.spatulaHome)
      this.spatula.rotation.copy(this.spatulaHomeRot)
      this.advancePhase({
        phase: 'pipe',
        stages: this.buildStagesFor('pipe'),
        tip: '外层抹平了。按客人要求挤 ' + normalizeOrder(this.data.order).rosettes + ' 朵奶油花'
      })
      this.outer.lip.visible = true
      this.coatCoverage = coverage
      return
    }
    const next = phase.replace('Spread', 'Fruit')
    this.fruitCount = 0
    // 关键修复：这层夹心已抹平，固化成独立奶油面。
    // 否则进入下一层时蒙版被清空，这层奶油会跟着消失
    const target = this.currentTargets()[0]
    target.ridge.visible = false
    target.smooth.material.alphaMap = null
    target.smooth.material.map = null
    target.smooth.material.transparent = false
    target.smooth.material.alphaTest = 0
    target.smooth.material.needsUpdate = true
    target.smooth.visible = true
    // 每抹完一步，抹刀放回案板原位
    this.spatula.position.copy(this.spatulaHome)
    this.spatula.rotation.copy(this.spatulaHomeRot)
    this.advancePhase({
      phase: next,
      fruitCount: 0, materialNote:'',
      tip: '本层要求：' + normalizeOrder(this.data.order).fillingText
    })
    // 本层没有夹心要求时直接盖下一层。阶段切换现在要播过渡卡片，
    // 必须等卡片播完、新阶段生效后再调，否则会被 onNextLayer 的阶段守卫拦掉。
    if (!normalizeOrder(this.data.order).fillings.length) this.afterTransition(() => this.onNextLayer())
  },

  onSelectFruit(e) {
    if (FRUIT_PHASES.includes(this.data.phase) && !this.data.reworking) {
      this.selectMaterial(e.currentTarget.dataset.type, this.data.fillingOptions, 'fruitType')
    }
  },

  extendJam(group,local) {
    const fruit=this.jamStroke
    if(fruit?.parent!==group)return false
    const mesh=fruit.children[0],path=mesh.userData.path
    const v=local.clone().sub(fruit.position)
    v.y-=.0012
    v.divideScalar(mesh.scale.x)
    if(path.length<128 && path[path.length-1].distanceTo(v)>.005){
      path.push(v)
      require('./core/jam-puddle.js').spread(mesh)
    }
    return true
  },

  placeFruit(hit, target) {
    if (!this.data.fillingOptions.some(item => item.key === this.data.fruitType && item.owned !== false)) return
    const index = this.data.phase === 'fill1Fruit' ? 0 : 1
    const group = this.fillings[index].fruits
    const local = group.worldToLocal(hit.point.clone())
    if (Math.sqrt(local.x * local.x + local.z * local.z) > 0.14) return
    if(this.data.fruitType==='jam'){
      if(Math.hypot(local.x,local.z)>.129)return
      local.y=this.fillings[index].smooth.position.y-group.position.y
      if(this.extendJam(group,local))return
    }
    // 果酱是摊状、要能叠成一片，间距阈值放宽到 .008；其他材料维持 .023
    const gap = this.data.fruitType === 'jam' ? .008 : .023
    if (group.children.some(child => Math.hypot(child.position.x-local.x,child.position.z-local.z)<gap)) return
    const fruit = this.createFruitModel(this.data.fruitType)
    fruit.userData.type = this.data.fruitType
    // A hidden ridge hit is below the finished cream and can bury the small cookie crumbs.
    if (this.data.fruitType === 'cookie' && target?.ridge === hit.object && !target.ridge.visible && target.smooth.visible) {
      local.y += target.smooth.position.y - target.ridge.position.y
    }
    fruit.position.set(local.x, local.y - .0012, local.z)
    group.add(fruit)
    if(this.data.fruitType==='jam'){fruit.userData.restY=fruit.position.y;this.jamStroke=fruit}
    else this.dropFruit(fruit)
    this.fruitCount = (this.fruitCount || 0) + 1
    // 记录每层用了什么水果，出品评分时核对订单要求
    this.fruitLayers = this.fruitLayers || [{}, {}]
    const rec = this.fruitLayers[index]
    rec[this.data.fruitType] = (rec[this.data.fruitType] || 0) + 1
    this.setData({ fruitCount: this.fruitCount, materialNote: this.hasWrongFruit(index) ? '夹心中有订单以外的材料，可取走错料。' : '' })
  },

  dropFruit(mesh) {
    mesh.userData.restY = mesh.position.y
    this.fruitDrops = this.fruitDrops || []
    this.fruitDrops.push({ mesh, start: Date.now(), scale: mesh.scale.clone() })
    mesh.position.y += .065
    if (mesh.userData.contactShadow) mesh.userData.contactShadow.visible = false
  },

  hasWrongFruit(index) {
    const rec = this.fruitLayers && this.fruitLayers[index]
    return this.data.order && rec && Object.keys(rec).some(key => !normalizeOrder(this.data.order).fillings.some(item => item.key === key) && rec[key]>0)
  },

  onClearCream() {
    if (!PIPE_PHASES.includes(this.data.phase) || !this.data.appliedCream || this.rework) return
    this.rework = {kind:'cream',start:Date.now(), column:0}
    this.setData({reworking:true,materialNote:'正在刮净本层奶油…'})
  },

  onClearFruit() {
    if (!FRUIT_PHASES.includes(this.data.phase) || !this.data.fruitCount || this.rework) return
    const index = this.data.phase==='fill1Fruit' ? 0 : 1
    const group = this.fillings[index].fruits
    const wrong = this.hasWrongFruit(index)
    const items = group.children.filter(c => !wrong || !normalizeOrder(this.data.order).fillings.some(item => item.key === c.userData.type))
    this.fruitDrops = (this.fruitDrops || []).filter(d => !items.includes(d.mesh))
    this.rework = {kind:'fruit',start:Date.now(),index,group,items}
    this.setData({reworking:true,materialNote:wrong ? '正在取走错料…' : '正在取走本层夹心…'})
  },

  advanceIngredients(now) {
    if (this.fruitDrops) this.fruitDrops = this.fruitDrops.filter(({ mesh, start, scale }) => {
      const progress = Math.min(1, Math.max(0, (now - start) / 480))
      const fall = Math.min(1, progress / .72)
      const settle = Math.max(0, (progress - .72) / .28)
      const squash = Math.sin(settle * Math.PI) * .10
      mesh.position.y = mesh.userData.restY + .065 * (1 - fall * fall)
      mesh.scale.copy(scale).multiply(new THREE.Vector3(1 + squash / 2, 1 - squash, 1 + squash / 2))
      if (mesh.userData.contactShadow) mesh.userData.contactShadow.visible = fall === 1
      return progress < 1
    })
    const a = this.rework
    if (!a) return
    // R9：刮除 650ms，播完后接 420ms 工具渐变归位。原先在 u===1 那一帧直接 copy 回原位，
    // 抹刀与裱花袋瞬移，视觉上就是「闪一下」。
    // 归位距离约 0.47m，240ms 在模拟器帧率下只够 1–2 帧、单帧位移仍达 0.47m，
    // 所以放宽到 420ms（约 10 帧，单帧位移降到 0.05m 左右），才真正看得出是滑回去。
    const SCRAPE_MS = 650, RETURN_MS = 420
    const u = Math.min(1,(now-a.start)/SCRAPE_MS)
    if (a.kind==='cream') {
      if (u < 1) {
        const current = Math.ceil(u*256)
        for (const key of Object.keys(this.asmMasks)) {
          const m = this.asmMasks[key]
          m.ctx.fillStyle = '#000'
          m.ctx.fillRect(a.column*m.w/256,0,(current-a.column)*m.w/256,m.h)
          m.tex.needsUpdate = true
        }
        a.column = current
        const target = this.currentTargets().find(t=>t.kind==='disc').ridge
        target.getWorldPosition(this.spatula.position)
        this.spatula.position.x += .15-.30*u
        this.spatula.position.y += .007
        this.spatula.rotation.set(0,-.7,0)
        return
      }
      // 归位阶段：从刮除终点缓动回原位，不再瞬移。
      // 起点必须在**进入归位的第一帧**记录：原先在 u<1 的最后一帧就记 scrapeEnd，
      // 而那一帧 u 已接近 1、下一帧立刻进归位，实测 240ms 的归位窗口被压缩到 1–2 帧，
      // 抹刀单帧位移 0.47m（等于整段位移），视觉上仍然是瞬移。
      if (!a.scrapeEnd) {
        a.scrapeEnd = now
        a.spatulaFrom = this.spatula.position.clone()
        a.spatulaRotFrom = this.spatula.rotation.clone()
        a.bagFrom = this.bag.position.clone()
        a.bagRotFrom = this.bag.rotation.clone()
      }
      const r = Math.min(1,(now-a.scrapeEnd)/RETURN_MS)
      const ease = r*r*(3-2*r)
      if (a.spatulaFrom) {
        this.spatula.position.lerpVectors(a.spatulaFrom, this.spatulaHome, ease)
        this.spatula.rotation.set(
          a.spatulaRotFrom.x+(this.spatulaHomeRot.x-a.spatulaRotFrom.x)*ease,
          a.spatulaRotFrom.y+(this.spatulaHomeRot.y-a.spatulaRotFrom.y)*ease,
          a.spatulaRotFrom.z+(this.spatulaHomeRot.z-a.spatulaRotFrom.z)*ease)
        this.bag.position.lerpVectors(a.bagFrom, this.bagHome, ease)
        this.bag.rotation.set(
          a.bagRotFrom.x+(this.bagHomeRot.x-a.bagRotFrom.x)*ease,
          a.bagRotFrom.y+(this.bagHomeRot.y-a.bagRotFrom.y)*ease,
          a.bagRotFrom.z+(this.bagHomeRot.z-a.bagRotFrom.z)*ease)
      }
      if (r >= 1) {
        this.spatula.position.copy(this.spatulaHome)
        this.spatula.rotation.copy(this.spatulaHomeRot)
        this.bag.position.copy(this.bagHome)
        this.bag.rotation.copy(this.bagHomeRot)
        this.rework = null
        this.setData({reworking:false})
        this.beginPipeStage(this.data.phase)
      }
      return
    } else {
      a.items.forEach(mesh => {
        mesh.position.y = mesh.userData.restY + .065*u
        mesh.scale.setScalar(1-u)
      })
      if (u===1) {
        const rec = this.fruitLayers[a.index]
        a.items.forEach(mesh => {
          a.group.remove(mesh)
          rec[mesh.userData.type]--
          disposeScene(mesh)
        })
        this.fruitCount = a.group.children.length
        this.setData({reworking:false,fruitCount:this.fruitCount,materialNote:'可以重新摆放夹心'})
      }
    }
    if (u===1) this.rework = null
  },

  fitLayer(sliceIndex, filled) {
    const slice = this.slices[sliceIndex]
    const pos = slice.geometry.attributes.position
    // 恢复原始倒角，避免反复盖层将全部底面点永久压成同一高度。
    const g=slice.geometry
    const original=g.userData.originalY || (g.userData.originalY=Float32Array.from({length:pos.count},(_,i)=>pos.getY(i)))
    // R10：盖层压平时下层底面下沉 FIT_LIFT，原本会吃掉下层的小料约 14mm。
    // 这里把同一层的小料组与接缝一起上抬补偿，保证小料完整露出。
    const FIT_LIFT = .014
    for (let i=0; i<pos.count; i++) {
      if (original[i]<0) pos.setY(i,filled ? -this.SLICE_H/2+FIT_LIFT : original[i])
    }
    pos.needsUpdate = true
    slice.geometry.computeBoundingSphere()
    const filling = this.fillings[sliceIndex-1]
    filling.seam.visible = filled
    if (filling.fruits) filling.fruits.position.y = this.SLICE_H / 2 + 0.006 + (filled ? FIT_LIFT : 0)
  },

  onNextLayer() {
    if (FRUIT_PHASES.indexOf(this.data.phase) < 0 || this.data.reworking || this.sliceAnims.length) return
    const required = normalizeOrder(this.data.order).fillings.reduce((sum, item) => sum + item.count, 0)
    if ((this.fruitCount || 0) < required) {
      wx.showToast({ title: '本层需要 ' + required + ' 份夹心材料', icon: 'none' })
      return
    }
    const isFirst = this.data.phase === 'fill1Fruit'
    const sliceIndex = isFirst ? 1 : 2
    // 盖回去时重新挂到蛋糕层级下，才会跟着转盘一起转
    const slice = this.slices[sliceIndex]
    this.fitLayer(sliceIndex,required > 0)
    this.cake.attach(slice)
    this.sliceAnims.push({
      mesh: slice, start: Date.now(), from: slice.position.clone(),
      target: new THREE.Vector3(0, this.SLICE_H * (sliceIndex + 0.5), 0)
    })
    const next = isFirst ? 'fill2Pipe' : 'coatPipe'
    this.advancePhase({
      phase: next,
      layerBusy: true,
      stages: this.buildStagesFor(next),
      tip: isFirst
        ? '第二层夹心：' + normalizeOrder(this.data.order).fillingText
        : '最后挤外层奶油：侧面和顶面都要挤到，裱花袋挤出来是带纹路的'
    })
    this.beginPipeStage(next)
  }
}
