// 收尾工序：挤花（星形花嘴）→ 表面装饰（水果/蜡烛）→ 写祝福 → 出品评分与金币
const THREE = require('./libs/three.js')
const storage = require('../../core/storage.js')
const { CREAM_COLORS, WISH_INKS, WISH_BOARDS, fillingItems, getItem } = require('../../core/catalog.js')
const { toNDC } = require('./core/touch-map.js')
const { createDecorationModel } = require('./core/cake-decor.js')
const { setBagPressure } = require('./core/bag-pressure.js')
const { disposeScene } = require('./core/dispose-scene.js')

const orders = require('../../core/orders.js')
const { evaluateCake } = require('../../core/scoring.js')

const BAG_AXIS = new THREE.Vector3(-1, 0, 0)
const SQUEEZE_DIRECTION = new THREE.Vector3(.18, -1, -.26).normalize()
const NOZZLE_LENGTH = .016
const ROSETTE_DURATION = 1000

// 星形花嘴挤出的奶油花：Lathe 轮廓 + 螺旋星形扰动，越往上越收尖
function createRosette() {
  const profile = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    profile.push(new THREE.Vector2(0.013 * (1 - t) + 0.0008, t * 0.02))
  }
  const geo = new THREE.LatheGeometry(profile, 24)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const angle = Math.atan2(z, x)
    const swirl = 1 + Math.cos(angle * 6 + y * 260) * 0.28
    pos.setX(i, x * swirl)
    pos.setZ(i, z * swirl)
  }
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xfff1dc, roughness: 0.48, metalness: 0 }))
}

function createCandle() {
  const group = new THREE.Group()
  const colors = [0xe8c47c, 0xc77857, 0x879ca2, 0xd8a1a5]
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0028, 0.0032, 0.045, 16),
    new THREE.MeshStandardMaterial({ color: colors[Math.floor(Math.random() * colors.length)], roughness: 0.58, metalness: 0 })
  )
  body.position.y = 0.0225
  group.add(body)
  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.004, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffc76e, emissive: 0xf08a2a, emissiveIntensity: 0.55, roughness: 0.42 })
  )
  flame.scale.set(1, 1.5, 1)
  flame.position.y = 0.05
  group.add(flame)
  return group
}

function placedDecorations(group) {
  const counts = {}
  for (const item of group?.children || []) {
    const { type, isDecoration } = item.userData
    if (isDecoration) counts[type] = (counts[type] || 0) + 1
  }
  return counts
}

module.exports = {
  createOrder() {
    const app = getApp()
    const save = (app.globalData && app.globalData.save) || {}
    return orders.createOrder(save)
  },

  isFinishingPhase() {
    return ['pipe', 'deco', 'write'].indexOf(this.data.phase) >= 0
  },

  // 挤花与装饰：点顶面放置，不做拖动
  finishingHit(t) {
    const p = toNDC(t.x, t.y, this.width, this.height)
    const ndc = new THREE.Vector2(p.x, p.y)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hits = this.raycaster.intersectObjects([this.outer.top.smooth, this.outer.top.ridge], false)
    return hits[0]
  },

  finishingTouch(t) {
    const hit = this.finishingHit(t)
    if (!hit) return
    const point = hit.point
    const local = this.decoGroup.worldToLocal(point.clone())
    if (Math.sqrt(local.x * local.x + local.z * local.z) > 0.15) return

    // Keep a narrow lane clear for either lettering style. Freeze its bearing at the first placement.
    if (this.wishBearing == null) this.wishBearing = -this.turntable.rotation.y
    const lane = local.clone().applyAxisAngle(new THREE.Vector3(0,1,0),-this.wishBearing)
    const tallDecoration = this.data.phase === 'deco' && (this.data.decoType === 'candle' || getItem(this.data.decoType)?.cat === 'deco')
    const piping = this.data.phase === 'pipe'
    const frontClearance = piping ? .032 : tallDecoration ? .115 : .052
    if (Math.abs(lane.x) < (piping ? .080 : .105) && lane.z > (piping ? -.032 : -.04) && lane.z < frontClearance) {
      wx.showToast({title:'这里要写字，挪开一点就好',icon:'none'})
      return
    }
    const radius = this.data.phase === 'pipe' ? .014 : this.data.decoType === 'candle' ? .006 : tallDecoration ? .026 : .018
    if (Math.hypot(local.x, local.z) + radius > .157) return
    const crowded = this.decoGroup.children.some(item =>
      Math.hypot(item.position.x - local.x, item.position.z - local.z) < radius + (item.userData.radius || .014))
    if (crowded) {
      wx.showToast({ title: '这里有些挤，试试旁边或撤销上一件', icon: 'none' })
      return
    }
    const phase = this.data.phase
    if (phase === 'pipe') {
      const rosette = createRosette()
      rosette.userData.isRosette = true
      rosette.material.color.set(this.creamColorValue || 0xfff6e8)
      rosette.userData.radius = .014
      rosette.position.set(local.x, local.y + .0006, local.z)
      rosette.visible = false
      this.decoGroup.add(rosette)
      this.pipeQueue.push(rosette)
      if (!this.pipeMotion) {
        this.setData({ pipeBusy: true })
        this.startRosette(Date.now())
      }
      return
    }

    if (phase === 'deco') {
      if (!this.data.decoOptions.some(item => item.key === this.data.decoType && item.owned !== false)) return
      let item
      if (this.data.decoType === 'candle') {
        item = createCandle()
      } else if (getItem(this.data.decoType)?.cat === 'deco') {
        item = this.createDecorationModel(this.data.decoType)
        item.rotation.y = this.wishBearing || 0
      } else {
        item = this.createFruitModel(this.data.decoType)
      }
      item.userData.type = this.data.decoType
      item.userData.isDecoration = true
      item.userData.radius = radius
      item.position.copy(local)
      item.position.y = local.y - .0012
      this.decoGroup.add(item)
      if (fillingItems(getApp().globalData.save || {}).some(option=>option.key===this.data.decoType)) this.dropFruit(item)
      this.setData({ decoCount: this.data.decoCount + 1 })
    }
  },

  resetRosetteMotion(showBag) {
    this.pipeQueue = []
    this.pipeMotion = null
    this.creamStroke = null
    setBagPressure(this.bag, 0)
    this.bag.scale.set(1, 1, 1)
    this.bag.position.copy(this.bagHome)
    this.bag.rotation.copy(this.bagHomeRot)
    this.bag.visible = showBag
  },

  startRosette(now) {
    const rosette = this.pipeQueue.shift()
    const point = rosette.getWorldPosition(new THREE.Vector3())
    this.pipeMotion = { rosette, point, start: now }
    this.bag.quaternion.setFromUnitVectors(BAG_AXIS, SQUEEZE_DIRECTION)
    this.bag.visible = true
    this.advanceRosette(now)
  },

  advanceRosette(now) {
    const { rosette, point, start } = this.pipeMotion
    const elapsed = now - start
    if (elapsed >= ROSETTE_DURATION) {
      rosette.visible = true
      rosette.scale.set(1, 1, 1)
      this.bag.visible = false
      this.bag.scale.set(1, 1, 1)
      setBagPressure(this.bag, 0)
      this.pipeMotion = null
      this.setData({ rosetteCount: this.data.rosetteCount + 1, pipeBusy: this.pipeQueue.length > 0 })
      // 下一朵从下一帧起步，保留袋子离开画面的间隔。
      return
    }
    const grow = THREE.MathUtils.clamp((elapsed - 180) / 530, 0, 1)
    const approach = Math.max(0, 1 - elapsed / 180)
    const lift = Math.max(0, (elapsed - 750) / 250)
    const squeeze = Math.sin(grow * Math.PI)
    setBagPressure(this.bag, squeeze)
    this.bag.position.copy(point)
      .addScaledVector(SQUEEZE_DIRECTION, -(NOZZLE_LENGTH + .105 * approach + .145 * lift))
    this.bag.position.y += .002 + .017 * grow
    rosette.visible = grow > 0
    rosette.scale.set(.3 + .7 * grow, Math.max(.025, grow), .3 + .7 * grow)
  },

  onFinishPipe() {
    if (this.data.phase !== 'pipe' || this.data.pipeBusy) return
    const required = orders.normalizeOrder(this.data.order).rosettes
    if (this.data.rosetteCount < required) {
      wx.showToast({ title: '客人需要 ' + required + ' 朵奶油花', icon: 'none' })
      return
    }
    this.resetRosetteMotion(false)
    this.advancePhase({
      phase: 'deco',
      stages: this.buildStagesFor('deco'),
      tip: '按订单摆放：' + orders.normalizeOrder(this.data.order).decorationText
    })
  },

  createDecorationModel(type) {
    return createDecorationModel(type, this.decorTextures && this.decorTextures.plaque)
  },

  onUndoDecoration() {
    if (this.data.phase !== 'deco') return
    const item = this.decoGroup.children.slice().reverse().find(child => child.userData.isDecoration)
    if (!item) return
    this.fruitDrops = (this.fruitDrops || []).filter(drop => drop.mesh !== item)
    this.decoGroup.remove(item)
    disposeScene(item)
    this.setData({ decoCount: Math.max(0, this.data.decoCount - 1) })
  },

  onSelectDeco(e) {
    if (this.data.phase === 'deco') this.selectMaterial(e.currentTarget.dataset.type, this.data.decoOptions, 'decoType')
  },

  onFinishDeco() {
    if (this.data.phase !== 'deco' || this.data.pendingMaterial) return
    const counts = placedDecorations(this.decoGroup)
    for (const item of orders.normalizeOrder(this.data.order).decorations) {
      const missing = item.count - (counts[item.key] || 0)
      if (missing > 0) return wx.showToast({ title: '还差 ' + missing + ' 件' + item.name, icon: 'none' })
    }
    this.advancePhase({
      phase: 'write',
      stages: this.buildStagesFor('write'),
      tip: '选择落款位置和颜色，写好后点「写上祝福」'
    })
  },

  onWishInput(e) {
    this._wishRequest = (this._wishRequest || 0)+1
    this.setData({ wish: e.detail.value, wishApplying: false })
    if (!e.detail.value.trim() && this.wishPlane) {
      this.wishPlane.visible = this.chocolateBoard.visible = false
      this.appliedWish = ''
    }
  },

  onWishMode(e) {
    const mode = e.currentTarget.dataset.mode
    if (this.data.phase!=='write' || !['plaque','cake'].includes(mode)) return
    this.setData({wishMode:mode})
    if (this.data.wish.trim()) this.applyWish(false)
  },

  onWishColor(e) {
    if (this.data.phase !== 'write') return
    const { palette, key } = e.currentTarget.dataset
    if (palette === 'ink' && WISH_INKS.some(color => color.key === key)) {
      this.setData({ wishInk: key })
    } else if (palette === 'board' && this.data.wishMode === 'plaque' && WISH_BOARDS.some(color => color.key === key)) {
      this.setData({ wishBoard: key })
    } else {
      return
    }
    if (this.data.wish.trim()) this.applyWish(false)
  },

  onApplyWish() {
    return this.applyWish(true)
  },

  async applyWish(notify) {
    if (this.data.phase !== 'write') return
    const text = (this.data.wish || '').trim()
    if (!text) return wx.showToast({title:'先写一句祝福吧',icon:'none'})
    const plaque = this.data.wishMode === 'plaque'
    const board = WISH_BOARDS.find(color => color.key === this.data.wishBoard) || WISH_BOARDS[0]
    const ink = WISH_INKS.find(color => color.key === this.data.wishInk)
    const inkColor = ink && ink.css || (plaque ? board.ink : '#49271e')
    const request = this._wishRequest = (this._wishRequest || 0) + 1
    this.setData({ wishApplying: true })
    try {
      const canvas = await this.getCanvas('#tex-wish')
      if (this._disposed || this.data.phase !== 'write' || this._wishRequest !== request) return
      const width = 512, height = 152
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, width, height)
      if (plaque) {
        const gradient = ctx.createLinearGradient(0, 0, 0, height)
        gradient.addColorStop(0, board.css)
        gradient.addColorStop(1, board.bottom)
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, width, height)
        ctx.strokeStyle = board.trim
        ctx.lineWidth = 2
        ctx.strokeRect(10, 10, 492, 132)
      }
      ctx.font = 'bold 94px sans-serif'
      const size = Math.floor(94 * Math.min(1, 456 / Math.max(1, ctx.measureText(text).width)))
      ctx.font = 'bold ' + size + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (ink && ink.css) {
        ctx.strokeStyle = ink.key === 'ivory' ? '#68503f' : '#fff3dc'
        ctx.lineWidth = 3
        ctx.lineJoin = 'round'
        ctx.strokeText(text, width / 2, height / 2 + 2)
      }
      ctx.fillStyle = inkColor
      ctx.fillText(text, width / 2, height / 2 + 2)
      if (!this.wishPlane) {
        this.wishPlane = new THREE.Mesh(new THREE.PlaneGeometry(.128,.035),
          new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false}))
        this.chocolateBoard = new THREE.Mesh(new THREE.BoxGeometry(.132,.036,.007),
          new THREE.MeshStandardMaterial({color:0x513021,roughness:.46}))
        this.wishMount = new THREE.Group()
        this.wishMount.add(this.chocolateBoard,this.wishPlane)
        this.cake.add(this.wishMount)
      }
      this.wishPlane.material.map.needsUpdate = true
      this.wishMount.rotation.order = 'YXZ'
      this.wishMount.rotation.set(plaque ? -.63 : -Math.PI/2,this.wishBearing == null ? -this.turntable.rotation.y : this.wishBearing,0)
      // The cream top rises to .153 at its centre; keep surface lettering above it.
      this.wishMount.position.y = plaque ? .161 : .154
      this.wishPlane.position.z = plaque ? .0038 : .0002
      this.chocolateBoard.material.color.set(board.edge)
      this.chocolateBoard.visible = plaque
      this.wishPlane.visible = true
      this.appliedWish = text
      if (notify) wx.showToast({ title: '祝福已写上', icon: 'none' })
    } catch (err) {
      if (!this._disposed && this._wishRequest === request) {
        wx.showToast({ title: '祝福未写入，请重试', icon: 'none' })
      }
    } finally {
      if (!this._disposed && this._wishRequest === request) this.setData({ wishApplying: false })
    }
  },

  // 按配比、工艺、抹面和顾客要求分项评分。
  onProduce() {
    // 只允许写字阶段出品，且每单只结算一次，防止重复触发重复发奖
    if (this.data.phase !== 'write' || this.data.wishApplying || this.settled || !this.data.order) return
    const evaluation = evaluateCake({
      order: this.data.order, recipe: this.data.recipe, defoam: this.defoamValue,
      coverage: this.coatCoverage, fruitLayers: this.fruitLayers, creamLayers: this.creamLayers,
      decorationCounts: placedDecorations(this.decoGroup), rosettes: this.data.rosetteCount, wish: this.appliedWish
    })
    const { score, stars, coins } = evaluation

    // 结算入库：金币、经验、等级、最佳成绩
    const app = getApp()
    const consumption = storage.consumeFillings(app.globalData.save, this.fruitLayers, placedDecorations(this.decoGroup))
    if (consumption.error) return wx.showToast({ title: consumption.error, icon: 'none' })
    let save = { ...consumption.save, unlocked: (app.globalData.save.unlocked || []).slice() }
    save.coins += coins
    save.exp = (save.exp || 0) + score
    save.completedOrders = (save.completedOrders || 0) + 1
    save.totalCakes = Math.max(save.totalCakes || 0, save.completedOrders - 1) + 1
    save.ratingCount = (save.ratingCount || 0) + 1
    save.totalScore = (save.totalScore || 0) + score
    save.bestScore = Math.max(save.bestScore || 0, score)
    let leveledUp = false
    while (save.exp >= save.level * 100) {
      save.exp -= save.level * 100
      save.level += 1
      leveledUp = true
    }
    if (leveledUp && save.unlocked.indexOf('candle') < 0 && save.level >= 2) {
      save.unlocked.push('candle')
    }
    const reward = storage.withStarterReward(save)
    // 结果页已经展示本次奖励，回首页不再重复弹到账通知。
    save = reward.amount ? { ...reward.save, starterRewardNotice: false } : reward.save
    if (!storage.save(save)) {
      wx.showToast({ title: '未能保存成绩，请再点一次出品', icon: 'none' })
      return
    }
    this.settled = true
    app.globalData.save = save
    try { wx.removeStorageSync('cake_studio_checkpoint') } catch (e) {}
    this.checkpoint = null

    this.advancePhase({
      phase: 'result',
      stages: this.buildStagesFor('result'),
      score,
      stars,
      coinsEarned: coins,
      scoreDetails: evaluation.details, rewardReason: evaluation.rewardReason,
      deductionSummary: evaluation.details.filter(item => item.deduction).map(item => item.label + ' −' + item.deduction).join(' · ') || '全部符合要求，这单没有扣分',
      quotedCoins: evaluation.quote, materialValue: evaluation.materialValue,
      starterBonus: reward.amount,
      level: save.level,
      totalCoins: save.coins,
      leveledUp,
      tip: '出品完成！点「再接一单」开始新的订单'
    })
  },

  onGoShop() {
    this.onCloseSheet()
    wx.navigateTo({ url: '/pages/shop/shop' })
  },

  onNextOrder() {
    this.settled = false
    this.onRestart()
    this.setData({
      order: this.createOrder(),
      rosetteCount: 0,
      decoCount: 0,
      wish: '',
      score: 0,
      coinsEarned: 0,
      starterBonus: 0, scoreDetails: [], rewardReason: ''
    })
    this.buildOptions()
  }
}

