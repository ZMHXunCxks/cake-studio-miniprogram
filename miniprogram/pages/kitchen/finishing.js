// 收尾工序：挤花（星形花嘴）→ 表面装饰（水果/蜡烛）→ 写祝福 → 出品评分与金币
const THREE = require('./libs/three.js')
const storage = require('../../core/storage.js')
const { recipe, finishCream, relief, matchWish } = require('./core/cream-style.js')
const { WISH_INKS, WISH_BOARDS, getItem } = require('../../core/catalog.js')
const { toNDC } = require('./core/touch-map.js')
const { createDecorationModel } = require('./core/cake-decor.js')
const { setBagPressure } = require('./core/bag-pressure.js')
const { liftBagAboveSurface } = require('./core/bag-clearance.js')
const { disposeScene } = require('./core/dispose-scene.js')

const orders = require('../../core/orders.js')
const { evaluateCake } = require('../../core/scoring.js')

const BAG_AXIS = new THREE.Vector3(-1, 0, 0)
const SQUEEZE_DIRECTION = new THREE.Vector3(.18, -1, -.26).normalize()
const NOZZLE_LENGTH = .016
const ROSETTE_DURATION = 1000
// 奶油花成型后的尺寸：底半径（含星形扰动）与高度，用于把装饰垫到花顶上
const ROSETTE_RADIUS = .0177
const FLOWER_SIZES = { 小: .72, 中: 1, 大: 1.4 }
const flowerScale = size => FLOWER_SIZES[size] || 1
const flowerRadius = mesh => ROSETTE_RADIUS * (mesh.userData.flowerScale || 1)
const ROSETTE_HEIGHT = .02
const FRUIT_DEPTH = {
  strawberry: .0038, mango: .0045, blueberry: .0045, kiwi: .002,
  banana: .002, peach: .0045, pineapple: .0045, cranberry: .0014
}
const TOP_NORMAL = new THREE.Vector3(0, 1, 0)

// 星形花嘴挤出的奶油花：Lathe 轮廓 + 螺旋星形扰动，越往上越收尖。
// 几何体与材质按颜色缓存：按住连挤会连续生成很多朵，每朵都新建几何体和材质
// 会持续申请显存并触发着色器编译，卡顿就出在这里。
let ROSETTE_GEOMETRY = null
let PRESSED_ROSETTE = null
const ROSETTE_MATERIALS = {}

function rosetteGeometry(pressed = false) {
  const cached = pressed ? PRESSED_ROSETTE : ROSETTE_GEOMETRY
  if (cached) return cached
  const profile = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const radius = .013 * (1 - t) + .0008
    profile.push(pressed
      ? new THREE.Vector2(radius + .0045 * Math.sin(Math.PI * t), .02 * Math.sin(2.38 * t))
      : new THREE.Vector2(radius, t * .02))
  }
  const geo = new THREE.LatheGeometry(profile, 24)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const angle = Math.atan2(z, x)
    const swirl = 1 + Math.cos(angle * 6 + y * (pressed ? 105 : 260)) * 0.28
    pos.setX(i, x * swirl)
    pos.setZ(i, z * swirl)
  }
  geo.computeVertexNormals()
  if (pressed) PRESSED_ROSETTE = geo
  else ROSETTE_GEOMETRY = geo
  return geo
}

function rosetteMaterial(color) {
  const key = String(color)
  if (!ROSETTE_MATERIALS[key]) {
    const material = new THREE.MeshStandardMaterial({ color: 0xfff1dc, roughness: 0.48, metalness: 0 })
    material.color.set(color)
    ROSETTE_MATERIALS[key] = material
  }
  return ROSETTE_MATERIALS[key]
}

function createRosette(color) {
  return new THREE.Mesh(rosetteGeometry(), rosetteMaterial(color))
}

function resetFlower(flower) {
  flower.geometry = rosetteGeometry()
  flower.scale.setScalar(flower.userData.flowerScale || 1)
}

function seatFruit(fruit, support, flowers, depth) {
  const scale = support.userData.flowerScale || 1
  const distance = Math.hypot(fruit.position.x - support.position.x, fruit.position.z - support.position.z)
  const pressure = Math.max(0, 1 - distance / (flowerRadius(support) + fruit.userData.radius))
  const spread = scale * (1 + .18 * pressure)
  if (pressure >= .5) support.geometry = rosetteGeometry(true)
  support.scale.set(spread, scale * (1 - .3 * pressure), spread)

  fruit.updateMatrixWorld(true)
  const model = fruit.children[0]
  const flesh = model.isMesh ? model : model.children[0]
  const ray = new THREE.Raycaster(new THREE.Vector3(), TOP_NORMAL)
  const point = new THREE.Vector3()
  const hits = []
  let lift = 0
  for (const flower of flowers) {
    if (!flower.userData.isRosette || flower.position.distanceTo(fruit.position) > flowerRadius(flower) + fruit.userData.radius) continue
    const vertices = flower.geometry.attributes.position
    for (let index = vertices.count - 1; index >= 0; index -= 2) {
      point.fromBufferAttribute(vertices, index).multiply(flower.scale).add(flower.position)
      if (point.y < fruit.position.y + lift - .0015) continue
      ray.ray.origin.set(point.x, fruit.position.y - .03, point.z)
      hits.length = 0
      ray.intersectObject(flesh, false, hits)
      if (hits.length) lift = Math.max(lift, point.y - hits[0].point.y)
    }
  }
  if (!lift) {
    resetFlower(support)
    if (!fruit.userData.freeAccent) fruit.position.y -= .0012
    return
  }
  fruit.position.y += Math.max(0, lift - depth)
  fruit.userData.contactShadow.visible = false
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
    // 免费点缀不参与计分或扣库存。
    if (isDecoration && !item.userData.freeAccent) counts[type] = (counts[type] || 0) + 1
  }
  return counts
}

// 目标落点脚下是否有奶油花。压花装饰按花位占位，不再只按顶面投影距离判断。
function rosetteUnderSpot(group, local, radius) {
  let best = null
  let bestDistance = Infinity
  for (const item of group?.children || []) {
    if (!item.userData.isRosette) continue
    const distance = Math.hypot(item.position.x - local.x, item.position.z - local.z)
    // 水平投影相交即可压花，不要求装饰落点正中花心。
    if (distance < radius + flowerRadius(item) && distance < bestDistance) {
      best = item
      bestDistance = distance
    }
  }
  return best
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

  onFlowerSize(e) {
    const size = e.currentTarget.dataset.size
    if (this.data.phase !== 'pipe' || !Object.keys(FLOWER_SIZES).includes(size)) return
    if ((this.data.flowerSize || '中') !== size) this.setData({ flowerSize: size })
  },

  spotRadius() {
    if (this.data.phase === 'pipe') return ROSETTE_RADIUS * flowerScale(this.data.flowerSize)
    if (this.data.decoType === 'strawberry') return .019
    if (this.data.decoType === 'candle') return .006
    if (this.data.decoType === 'jam') return .025
    return this.data.phase === 'deco' && getItem(this.data.decoType)?.cat === 'deco' ? .026 : .018
  },

  // 落点是否可用。'' = 可用；'OUT' = 落在蛋糕外（静默忽略）；其余是给玩家看的提示文案。
  spotBlockReason(local) {
    const radius = this.spotRadius()
    if (Math.hypot(local.x, local.z) > Math.min(.15, .157 - radius)) return 'OUT'
    if (this.wishBearing == null) this.wishBearing = -this.turntable.rotation.y
    const supportRosette = this.data.phase === 'deco'
      ? rosetteUnderSpot(this.decoGroup, local, radius)
      : null
    if (supportRosette) {
      // 旧装饰没有 supportRosette 标记时，用花心距离兜底，避免升级前摆的同一朵花被重复占用。
      const sameFlower = this.decoGroup.children.some(item => {
        if (!item.userData.isDecoration) return false
        if (item.userData.supportRosette) return item.userData.supportRosette === supportRosette.uuid
        return Math.hypot(item.position.x - supportRosette.position.x, item.position.z - supportRosette.position.z) < flowerRadius(supportRosette) + radius
      })
      if (sameFlower) return '这朵花上已经放了一件，试试旁边或撤销上一件'
    }
    const crowded = this.decoGroup.children.some(item => {
      // 奶油花本身不挡装饰；坐在其他花位上的装饰也不再按顶面投影抢位。
      if (this.data.phase === 'deco' && item.userData.isRosette) {
        if (supportRosette) return false
        // 已离开花盘的落点不垫高；紧贴其他花的边缘仍提示拥挤。
        return Math.hypot(item.position.x - local.x, item.position.z - local.z) < radius + flowerRadius(item) + .006
      }
      if (supportRosette && item.userData.isDecoration && item.userData.supportRosette) return false
      return Math.hypot(item.position.x - local.x, item.position.z - local.z) < radius + (item.userData.radius || .014)
    })
    if (crowded) return '这里有些挤，试试旁边或撤销上一件'
    return ''
  },

  // 装饰落点压在奶油花上时，返回需要垫高的高度。花是锥形：离花心越近越高，
  // 花心落在装饰范围内就垫到花尖，这样装饰坐在花上而不是穿进花里。
  rosetteSupport(local, radius) {
    let lift = 0
    for (const item of this.decoGroup.children) {
      if (!item.userData.isRosette) continue
      const edge = Math.hypot(item.position.x - local.x, item.position.z - local.z) - radius
      const span = flowerRadius(item)
      if (edge >= span) continue
      const flowerHeight = ROSETTE_HEIGHT * (item.userData.flowerScale || 1) * (1 - Math.max(0, edge) / span)
      // 相邻射线落点高度可能不同，须计入花底的实际高度，避免压花装饰陷进花尖。
      const height = item.position.y - local.y + flowerHeight
      if (height > lift) lift = height
    }
    return lift > 0 ? lift + .0012 : 0
  },

  // R11：按住不动时，手指正下方已被上一朵占住，就以它为圆心一圈圈向外找最近空位。
  // 在屏幕空间取点再射线求交，保证落点一定贴着奶油面；判定仍走 spotBlockReason。
  findNearbySpot(t) {
    // 用相隔 3 厘米的两个投影点估算屏幕比例。
    const origin = this.decoGroup.getWorldPosition(new THREE.Vector3())
    const screenOrigin = origin.clone().project(this.camera)
    const screenOffset = origin.clone().add(new THREE.Vector3(.03, 0, 0)).project(this.camera)
    const pxPerMeter = Math.hypot(
      (screenOffset.x - screenOrigin.x) * .5 * this.width,
      (screenOffset.y - screenOrigin.y) * .5 * this.height
    ) / .03
    if (!(pxPerMeter > 0)) return null

    // 从内圈向外找，返回第一个可用落点。
    const step = Math.max(16, pxPerMeter * .031) // 一圈半径 ≈ 两朵花的间距
    const maxRadius = pxPerMeter * .12           // 最多找手指周围 12cm
    for (let ring = 1; ring * step <= maxRadius; ring++) {
      const count = ring * 6
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + ring * .5
        const hit = this.finishingHit({
          x: t.x + Math.cos(angle) * ring * step,
          y: t.y + Math.sin(angle) * ring * step
        })
        if (!hit) continue
        const local = this.decoGroup.worldToLocal(hit.point.clone())
        if (!this.spotBlockReason(local)) return { point: hit.point, local }
      }
    }
    return null
  },

  // 返回 'placed' | 'miss' | 'blocked' | 'full'。
  // auto=true 是「按住连挤」的自动补位：落点被挡不弹提示，改为在手指附近找空位；
  // 周围都挤满了才返回 'full'，由调用方停止连挤。
  finishingTouch(t, auto) {
    // 未选到已拥有的装饰时，不占用写字方向，也不产生位置反馈。
    const option = this.data.phase === 'deco' && this.data.decoOptions.find(o => o.key === this.data.decoType && o.owned !== false)
    if (this.data.phase === 'deco' && !option) return 'miss'
    const hit = this.finishingHit(t)
    if (!hit) return 'miss'
    let local = this.decoGroup.worldToLocal(hit.point.clone())
    if(this.data.phase==='deco' && this.data.decoType==='jam' && this.jamStroke){
      if(Math.hypot(local.x,local.z)>.124)return 'miss'
      if(this.extendJam(this.decoGroup,local))return 'placed'
    }
    const reason = this.spotBlockReason(local)
    if (reason && auto) {
      const spot = this.findNearbySpot(t)
      if (!spot) return 'full'
      local = spot.local
    } else if (reason) {
      if (reason === 'OUT') return 'miss'
      wx.showToast({ title: reason, icon: 'none' })
      return 'blocked'
    }

    // 落点确定后，挤花和装饰都使用装饰组的局部坐标。
    const phase = this.data.phase
    if (phase === 'pipe') {
      const rosette = createRosette(this.creamColorValue || 0xfff6e8)
      rosette.userData.isRosette = true
      // 档位随花保存，动画中途切换也不变。
      rosette.userData.flowerScale = flowerScale(this.data.flowerSize)
      rosette.userData.radius = this.spotRadius()
      rosette.position.set(local.x, local.y + .0006, local.z)
      rosette.visible = false
      this.decoGroup.add(rosette)
      this.pipeQueue.push(rosette)
      // R11：每次点按都立即起一朵，不再等上一朵播完。
      this.startRosette(Date.now())
      if (!this.data.pipeBusy) this.setData({ pipeBusy: true })
      return 'placed'
    }

    if (phase === 'deco') {
      let item
      if (this.data.decoType === 'candle') {
        item = createCandle()
      } else if (getItem(this.data.decoType)?.cat === 'deco') {
        item = this.createDecorationModel(this.data.decoType)
        item.rotation.y = this.wishBearing || 0
      } else {
        item = this.createFruitModel(this.data.decoType)
      }
      const radius = this.spotRadius()
      const supportRosette = rosetteUnderSpot(this.decoGroup, local, radius)
      item.userData.freeAccent = !!option.freeAccent
      // 当前切面草莓倾斜后，最低果肉顶点高于包围盒底面 4.96 mm。
      if (this.data.decoType === 'strawberry') item.children[0].position.y -= .00496
      item.userData.type = this.data.decoType
      item.userData.isDecoration = true
      item.userData.radius = radius
      if (supportRosette) item.userData.supportRosette = supportRosette.uuid
      item.position.copy(local)
      const depth = FRUIT_DEPTH[item.userData.type]
      if (supportRosette && depth) {
        seatFruit(item, supportRosette, this.decoGroup.children, depth)
      } else {
        item.position.y = local.y - (option.freeAccent ? 0 : .0012) + this.rosetteSupport(local, radius)
      }
      this.decoGroup.add(item)
      if(this.data.decoType==='jam')this.jamStroke=item
      this.setData({ decoCount: this.data.decoCount + 1 })
      return 'placed'
    }
    return 'miss'
  },

  resetRosetteMotion(showBag) {
    this.pipeQueue = []
    this.pipeMotion = null
    this.pipeMotions = []
    this._pendingRosettes = 0
    this._lastRosetteUi = 0
    this.pipeHold = null
    this.creamStroke = null
    setBagPressure(this.bag, 0)
    this.bag.scale.set(1, 1, 1)
    this.bag.position.copy(this.bagHome)
    this.bag.rotation.copy(this.bagHomeRot)
    this.bag.visible = showBag
  },

  // R11：多朵并行生长。原先 pipeQueue 串行，每朵要等上一朵 1000ms 播完，
  // 观感就是「点一下挤一下」。现在每朵独立计时，袋子跟随最新一朵。
  startRosette(now) {
    const rosette = this.pipeQueue.shift()
    if (!rosette) return
    const point = rosette.getWorldPosition(new THREE.Vector3())
    this.pipeMotions = this.pipeMotions || []
    this.pipeMotions.push({ rosette, point, start: now, counted: false })
    this.pipeMotion = this.pipeMotions[this.pipeMotions.length - 1]
    this.bag.quaternion.setFromUnitVectors(BAG_AXIS, SQUEEZE_DIRECTION)
    this.bag.visible = true
    this.advanceRosette(now)
  },

  advanceRosette(now) {
    const list = this.pipeMotions || []
    if (!list.length) {
      this.pipeMotion = null
      return
    }
    let latest = null
    for (let i = list.length - 1; i >= 0; i--) {
      const { rosette, point, start, counted } = list[i]
      const elapsed = now - start
      const scale = rosette.userData.flowerScale || 1
      if (elapsed >= ROSETTE_DURATION) {
        rosette.visible = true
        rosette.scale.setScalar(scale)
        if (!counted) {
          this._pendingRosettes = (this._pendingRosettes || 0) + 1
        }
        list.splice(i, 1)
        continue
      }
      const grow = THREE.MathUtils.clamp((elapsed - 180) / 530, 0, 1)
      rosette.visible = grow > 0
      rosette.scale.set(.3 + .7 * grow, Math.max(.025, grow), .3 + .7 * grow).multiplyScalar(scale)
      latest = { rosette, point, start, elapsed, grow }
    }
    // 袋子跟随最新一朵；全部播完后收起。
    if (!latest) {
      this.pipeMotion = null
      this.bag.visible = false
      this.bag.scale.set(1, 1, 1)
      setBagPressure(this.bag, 0)
      this.setData({
        pipeBusy: this.pipeQueue.length > 0,
        rosetteCount: this.data.rosetteCount + (this._pendingRosettes || 0)
      })
      this._pendingRosettes = 0
      return
    }
    if (this._pendingRosettes && now - (this._lastRosetteUi || 0) >= 500) {
      this._lastRosetteUi = now
      this.setData({ rosetteCount: this.data.rosetteCount + this._pendingRosettes })
      this._pendingRosettes = 0
    }
    this.pipeMotion = latest
    const { point, elapsed, grow } = latest
    const approach = Math.max(0, 1 - elapsed / 180)
    const lift = Math.max(0, (elapsed - 750) / 250)
    const squeeze = Math.sin(grow * Math.PI)
    setBagPressure(this.bag, squeeze)
    this.bag.position.copy(point)
      .addScaledVector(SQUEEZE_DIRECTION, -(NOZZLE_LENGTH + .105 * approach + .145 * lift))
    this.bag.position.y += .002 + .017 * grow * (latest.rosette.userData.flowerScale || 1)
    // N5 净空保险：袋身任何部分都不得进入奶油面（正常姿态下不会触发）
    liftBagAboveSurface(this.bag, point, TOP_NORMAL)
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
    if (item.userData.supportRosette && FRUIT_DEPTH[item.userData.type]) {
      const flower = this.decoGroup.children.find(child => child.uuid === item.userData.supportRosette)
      if (flower) resetFlower(flower)
    }
    this.fruitDrops = (this.fruitDrops || []).filter(drop => drop.mesh !== item)
    this.decoGroup.remove(item)
    disposeScene(item)
    this.setData({ decoCount: Math.max(0, this.data.decoCount - 1) })
  },

  onSelectDeco(e) {
    if (this.data.phase === 'deco') this.selectMaterial(e.currentTarget.dataset.type, this.data.decoOptions, 'decoType')
  },

  styleCream(color) {
    finishCream(this.outer, color)
    this.outer.trim.visible = true
    const { board, style } = recipe(color.key)
    this.setData({ wishBoard: board, wishStyle: style, wishInk: 'auto' })
  },

  onFinishDeco() {
    if (this.data.phase !== 'deco' || this.data.pendingMaterial) return
    const counts = placedDecorations(this.decoGroup)
    for (const item of orders.normalizeOrder(this.data.order).decorations) {
      const missing = item.count - (counts[item.key] || 0)
      if (missing > 0) return wx.showToast({ title: '还差 ' + missing + ' 件' + item.name, icon: 'none' })
    }
    const match = recipe(this.creamLayers?.coat || this.data.creamColor)
    this.advancePhase({
      phase: 'write', wishBoard: match.board, wishStyle: match.style,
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
    let patch
    if (palette === 'ink' && WISH_INKS.some(color => color.key === key)) {
      const board = this.data.wishMode === 'plaque' && WISH_BOARDS.find(b=>b.key===this.data.wishBoard)
      const auto = matchWish(this.creamLayers?.coat || this.data.creamColor, placedDecorations(this.decoGroup), board)
      patch={wishInk:key,wishStyle:key==='auto'?auto.style:this.data.wishStyle}
    } else if (palette === 'board' && this.data.wishMode === 'plaque' && WISH_BOARDS.some(color => color.key === key)) {
      patch={wishBoard:key}
    } else {
      return
    }
    if (this.data.wish.trim()) return this.applyWish(false,patch)
    this.setData(patch)
  },

  onApplyWish() {
    return this.applyWish(true)
  },

  async applyWish(notify,patch={}) {
    if (this.data.phase !== 'write') return
    const text = (this.data.wish || '').trim()
    if (!text) return wx.showToast({title:'先写一句祝福吧',icon:'none'})
    const plaque = this.data.wishMode === 'plaque'
    const board = WISH_BOARDS.find(color => color.key === (patch.wishBoard||this.data.wishBoard)) || WISH_BOARDS[0]
    const ink = WISH_INKS.find(color => color.key === (patch.wishInk||this.data.wishInk))
    const auto = matchWish(this.creamLayers?.coat || this.data.creamColor, placedDecorations(this.decoGroup), plaque && board)
    const inkColor = ink?.css || auto.ink
    const style = ink?.css ? this.data.wishStyle : auto.style
    const request = this._wishRequest = (this._wishRequest || 0) + 1
    this.setData({ ...patch, wishStyle:style, wishApplying:true })
    try {
      const canvas = await this.getCanvas('#tex-wish')
      if (this._disposed || this.data.phase !== 'write' || this._wishRequest !== request) return
      const width = 512, height = 152
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, width, height)
      if (!this.wishPlane) {
        this.wishPlane = new THREE.Mesh(new THREE.PlaneGeometry(.128,.035),
          new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthTest:false,depthWrite:false}))
        this.wishPlane.material.map.colorSpace = THREE.SRGBColorSpace
        this.chocolateBoard = new THREE.Mesh(new THREE.BoxGeometry(.132,.036,.007),
          new THREE.MeshStandardMaterial({color:0x513021,roughness:.46}))
        this.wishMount = new THREE.Group()
        this.wishMount.renderOrder = 10
        this.wishMount.add(this.chocolateBoard,this.wishPlane)
        this.cake.add(this.wishMount)
      }
      ctx.font = 'bold 94px sans-serif'
      const size = Math.floor(94 * Math.min(1, 456 / Math.max(1, ctx.measureText(text).width)))
      ctx.font = 'bold ' + size + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      relief(ctx, this.wishPlane, text, inkColor, style)
      const lettering = this.wishPlane.getObjectByName('wish-relief')
      lettering.renderOrder = 1
      Object.assign(lettering.material, { transparent: true, depthTest: false, depthWrite: false })
      if (plaque) {
        const gradient = ctx.createLinearGradient(0, 0, 0, height)
        gradient.addColorStop(0, auto.top)
        gradient.addColorStop(1, board.bottom)
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, width, height)
        ctx.strokeStyle = board.trim
        ctx.lineWidth = 2
        ctx.strokeRect(10, 10, 492, 132)
      }
      // 保留全分辨率字底与细描边，保护长祝福中的细笔画。
      ctx.strokeStyle = !ink?.css ? auto.outline : new THREE.Color(inkColor).getHSL({}).l > .4 ? '#60392e' : '#fff1d8'
      ctx.lineWidth = 4
      ctx.lineJoin = 'round'
      ctx.strokeText(text, width / 2, height / 2 + 2)
      ctx.fillStyle = inkColor
      ctx.fillText(text, width / 2, height / 2 + 2)
      this.wishPlane.material.map.needsUpdate = true
      this.wishMount.rotation.order = 'YXZ'
      this.wishMount.rotation.set(plaque ? -.63 : -Math.PI/2,this.wishBearing == null ? -this.turntable.rotation.y : this.wishBearing,0)
      // The cream top rises to .153 at its centre; keep surface lettering above it.
      this.wishMount.position.y = plaque ? .166 : .154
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
    const explain = title => {
      this.setData({ tip: title })
      wx.showToast({ title, icon: 'none' })
    }
    if (this.settled) return explain('本单已评分，请查看结果或再接一单')
    if (!this.data.order) return explain('没有可评分的订单，请先接单')
    if (this.data.phase !== 'write') return explain('请先完成制作，进入写字步骤后评分')
    if (this.data.wishApplying) return explain('祝福正在写入，请稍后再点评分')
    // 写字面板已出现时，镜头仍可能在换步。必须在入库前拦下，避免结果换步被拒却已发奖。
    if (this.phaseTransition) return explain('正在切换工序，请稍后再点评分')
    const wish = (this.data.wish || '').trim()
    if (wish && wish !== (this.appliedWish || '')) return explain('请先点「写上祝福」，再出品评分')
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

    // R12：出品前确保祝福挂在成品上并可见。原先若祝福在写完后被隐藏（清空输入、
    // 切阶段或转盘带动），出品与弹窗背景里就看不到祝福。
    this.ensureWishVisible()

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
      resultModalOpen: true, admireMode: false, resultModalLeaving: false,
      resultBackdrop: this.captureResultBackdrop(),
      tip: '出品完成！点「再接一单」开始新的订单'
    })
  },

  // R12：出品与弹窗期间保证祝福可见。祝福挂点跟随蛋糕，不随转盘转动走偏。
  ensureWishVisible() {
    const text = (this.appliedWish || this.data.wish || '').trim()
    if (!text || !this.wishPlane || !this.wishMount) return
    this.wishPlane.visible = true
    if (this.chocolateBoard) this.chocolateBoard.visible = this.data.wishMode === 'plaque'
    // 挂点保持在蛋糕上，避免出品阶段蛋糕姿态变化把它甩到别处
    if (this.wishMount.parent !== this.cake) this.cake.add(this.wishMount)
    // 重新渲染一次祝福贴图，防止纹理被释放后变空白
    if (this.wishPlane.material.map) this.wishPlane.material.map.needsUpdate = true
  },

  // 弹窗期间原生 webgl canvas 层级高于普通 view，会把弹窗卡片盖住（与订单详情浮层同一问题）。
  // 打开弹窗前先读出当前渲染帧当背景，再由 WXML 隐藏 canvas。
  captureResultBackdrop() {
    try {
      if (!this.canvas?.toDataURL || !this.webglRenderer) return ''
      this.contactShadows?.update()
      this.webglRenderer.render(this.scene, this.camera)
      return this.canvas.toDataURL('image/jpeg', .46)
    } catch (error) {
      return ''
    }
  },

  // 关闭「恭喜」弹窗进入欣赏模式：成品完整可见、可转动视角
  onCloseResultModal() {
    if (!this.data.resultModalOpen || this.data.resultModalLeaving) return
    this.setData({ resultModalLeaving: true })
    clearTimeout(this.resultModalTimer)
    this.resultModalTimer = setTimeout(() => {
      this.resultModalTimer = null
      if (this._disposed || this.data.phase !== 'result') return
      this.setData({ resultModalOpen: false, resultModalLeaving: false, admireMode: true, resultBackdrop: '' })
    }, 300)
  },

  // 完成弹窗只出现一次。回看直接显示可操作的评分明细入口。
  onReopenResult() {
    if (this.data.phase !== 'result') return
    clearTimeout(this.resultModalTimer)
    this.resultModalTimer = null
    if (this.data.decorPanelOpen) return
    this.ensureWishVisible()
    this.setData({
      resultModalOpen: false, resultModalLeaving: false, admireMode: false,
      resultBackdrop: '', viewPanelOpen: false, viewMode: false
    })
  },

  onGoShop() {
    this.onCloseSheet()
    wx.navigateTo({ url: '/pages/shop/shop' })
  },

  // R13：回到主界面。首页不是 tabBar 页面，用 reLaunch 清空页面栈，
  // 避免从首页再进厨房时带着上一单的残留状态。本单结算在进入 result 时已完成。
  onGoHome() {
    if (this.data.phase !== 'result') return
    clearTimeout(this.resultModalTimer)
    this.resultModalTimer = null
    wx.reLaunch({ url: '/pages/home/home' })
  },

  onNextOrder() {
    this.settled = false
    clearTimeout(this.resultModalTimer)
    this.resultModalTimer = null
    this.onRestart()
    this.setData({
      order: this.createOrder(),
      rosetteCount: 0,
      decoCount: 0,
      wish: '',
      score: 0,
      coinsEarned: 0,
      starterBonus: 0, scoreDetails: [], rewardReason: '',
      resultModalOpen: false, resultModalLeaving: false, admireMode: false, resultBackdrop: ''
    })
    this.buildOptions()
  }
}

