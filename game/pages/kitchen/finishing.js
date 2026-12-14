const contact = require('./core/topping-contact.js')
const { wx, getApp } = require('../../runtime/platform.js')
// 收尾工序：挤花（星形花嘴）→ 表面装饰（水果/蜡烛）→ 写祝福 → 出品评分与金币
const THREE = require('./libs/three.js')
const storage = require('../../core/storage.js')
const checkpoints = require('../../core/checkpoint.js')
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
// 在玩家视线方向的坐标系里找整行文字的空位。材料用实测的水平包围圆。
function wishSpot(all,angle,plaque,width){
  const cos=Math.cos(angle),sin=Math.sin(angle)
  const blocks=all.map(b=>({x:cos*b.x-sin*b.z,z:sin*b.x+cos*b.z,r:b.r+.003,h:Math.max(0,b.y-.15)}))
  for(const scale of [1,.88,.75]){
    const w=scale*(plaque?.066:width/2),d=scale*(plaque?.018:.014)
    let best=null,cost=Infinity
    for(let iz=-16;iz<=16;iz++)for(let ix=-17;ix<=17;ix++){
      const x=ix*.008,z=iz*.008
      if(Math.hypot(Math.abs(x)+w,Math.abs(z)+d)>.146)continue
      const score=Math.hypot(x,z-.016)
      if(score>=cost)continue
      // 屏幕前方高水果还可能挡字，留出额外视线距离。
      const blocked=blocks.some(b=>{
        const dx=Math.max(0,Math.abs(x-b.x)-w)
        const dz=Math.max(0,Math.abs(z-b.z)-d-(b.z>z?b.h*.72:0))
        return dx*dx+dz*dz<b.r*b.r
      })
      if(!blocked){best={x,z,scale};cost=score}
    }
    if(best)return best
  }
  return {x:0,z:0,scale:1,side:true}
}

const crown=(x,z)=>.142+.010*Math.max(0,1-(x*x+z*z)/(.157*.157))
function fitWish(page,plaque,width){
  const {cake,camera,wishMount:mount,wishPlane:plane,chocolateBoard:board}=page
  const eye=cake.worldToLocal(camera.getWorldPosition(new THREE.Vector3()))
  const angle=Math.atan2(eye.x,eye.z)
  const slot=wishSpot(contact.obstacles(page.decoGroup),angle,plaque,width)
  const {x,z,scale,side}=slot
  mount.rotation.set(side?0:plaque?-.63:-Math.PI/2,angle,0,'YXZ')
  mount.scale.setScalar(scale)
  const base=side?.072:plaque?crown(x,z+.012*scale)+.0158*scale:crown(x,z)
  mount.position.set(Math.cos(angle)*x+Math.sin(angle)*z,base,Math.cos(angle)*z-Math.sin(angle)*x)
  mount.userData.slot=slot
  plane.position.z=plaque?.0038:.0004
  // 贴图、凸字、侧面铭牌使用同一个曲率。每次从原始顶点计算，切色不累计变形。
  for(const mesh of [plane,plane.children[0],board]){
    const g=mesh.geometry,a=g.attributes.position
    const raw=g.userData.flat||(g.userData.flat=a.array.slice())
    for(let i=0;i<a.count;i++){
      const u=raw[3*i],v=raw[3*i+1],h=raw[3*i+2]
      if(side){
        const r=.157+(plaque?.0034:0)+h+(mesh===board?0:plane.position.z)
        const arc=u*1.4/.157
        a.setXYZ(i,r*Math.sin(arc),v*1.65,r*Math.cos(arc)-(mesh===board?0:plane.position.z))
      }else a.setXYZ(i,u,v,h+(plaque?0:(crown(x+u*scale,z-v*scale)-base)/scale))
    }
    a.needsUpdate=true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }
  return side?'侧面':plaque?'顶面铭牌':'顶面'
}

const ROSETTE_DURATION = 1000
// 奶油花成型后的尺寸：底半径（含星形扰动）与高度，用于把装饰垫到花顶上
const ROSETTE_RADIUS = .0177
const FLOWER_SIZES = { 小: .88, 中: 1.22, 大: 1.52 }
const flowerScale = size => FLOWER_SIZES[size] || 1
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
    const radius = .013 * (1 - t ** 1.55) + .0008
    profile.push(pressed
      ? new THREE.Vector2(radius + .0045 * Math.sin(Math.PI * t), .02 * Math.sin(2.38 * t))
      : new THREE.Vector2(radius, t * .02))
  }
  const geo = new THREE.LatheGeometry(profile, 48)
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
  const shades=[]
  for(let i=0;i<pos.count;i++){
    const y=pos.getY(i)
    const a=Math.atan2(pos.getZ(i),pos.getX(i))
    const lum=(.73+.26*Math.cos(a*6+y*(pressed?105:260)))*Math.min(1,.56+y*76)
    shades.push(lum,lum*.94,lum*.90)
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(shades,3))
  geo.computeVertexNormals()
  if (pressed) PRESSED_ROSETTE = geo
  else ROSETTE_GEOMETRY = geo
  return geo
}

function rosetteMaterial(color) {
  const key = String(color)
  if (!ROSETTE_MATERIALS[key]) {
    const material = new THREE.MeshStandardMaterial({ vertexColors:true,color: 0xfff1dc, roughness: 0.48, metalness: 0 })
    material.color.set(color)
    ROSETTE_MATERIALS[key] = material
  }
  return ROSETTE_MATERIALS[key]
}

function createRosette(color) {
  return new THREE.Mesh(rosetteGeometry(), rosetteMaterial(color))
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

module.exports = {
  createOrder() {
    const app = getApp()
    const save = (app.globalData && app.globalData.save) || {}
    return wx.progress?.current().order || orders.createOrder(save)
  },

  isFinishingPhase() {
    return ['pipe', 'deco', 'write'].indexOf(this.data.phase) >= 0
  },

  // 挤花与装饰：点顶面放置，不做拖动
  finishingHit(t, onItem = false) {
    const p = toNDC(t.x, t.y, this.width, this.height)
    const ndc = new THREE.Vector2(p.x, p.y)
    this.raycaster.setFromCamera(ndc, this.camera)
    const hits = this.raycaster.intersectObjects([this.outer.top.smooth, this.outer.top.ridge], false)
    if (onItem && this.data.phase==='deco') {
      return contact.surfaceHit(this.decoGroup,this.raycaster,[this.outer.top.smooth,this.outer.top.ridge],hits[0])
    }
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
    // 顶饰由接触求解决定落点，挤花仍自动寻找空位。
    if (this.data.phase === 'deco') return ''
    const crowded = this.decoGroup.children.some(item =>
      Math.hypot(item.position.x-local.x,item.position.z-local.z) < radius+(item.userData.radius||.014))
    return crowded ? '奶油花太近了，试试旁边' : ''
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
    const hit = this.finishingHit(t,true)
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
      item.userData.freeAccent = !!option.freeAccent
      // 当前切面草莓倾斜后，最低果肉顶点高于包围盒底面 4.96 mm。
      if (this.data.decoType === 'strawberry') item.children[0].position.y -= .00496
      item.userData.type = this.data.decoType
      item.userData.isDecoration = true
      item.userData.radius = radius
      item.position.copy(local)
      if(!option.freeAccent)item.position.y-=.0012
      if(!contact.place(this.decoGroup,item,()=>rosetteGeometry(true),{surface:this.outer.top.smooth})){
        disposeScene(item)
        wx.showToast({title:'这里放不稳，试试旁边',icon:'none'})
        return 'blocked'
      }
      if(this.data.decoType==='jam')this.jamStroke=item
      this.setData({ decoReady:this.decorationsReady(),decoCount: this.data.decoCount + 1 })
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

  captureArt(){
    if(!this.isFinishingPhase()||!this.decoGroup)return
    const items=this.decoGroup.children.filter(o=>o.userData.isRosette||o.userData.isDecoration).map(o=>{
      const u=o.userData
      return {type:u.isRosette?'rosette':u.type,r:u.radius||.012,
        p:o.position.toArray(),q:o.quaternion.toArray(),s:u.isRosette?Array(3).fill(u.flowerScale||1):o.scale.toArray()}
    })
    return {items,wish:this.appliedWish===this.data.order.wish,mode:this.data.wishMode||'cake',
      ink:this.data.wishInk||'auto',board:this.data.wishBoard||''}
  },
  async restoreArt(art,phase){
    if(!Array.isArray(art.items)||art.items.length>500)return
    let flowers=0,count=0
    for(const a of art.items){
      if(!a||![a.p,a.q,a.s].every((v,i)=>Array.isArray(v)&&v.length===(i===1?4:3)&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=10)))continue
      const option=this.data.decoOptions.find(it=>it.key===a.type&&it.owned)
      const flower=a.type==='rosette'
      if(!flower&&!option)continue
      const obj=flower?createRosette(this.creamColorValue):a.type==='candle'?createCandle():getItem(a.type)?.cat==='deco'?this.createDecorationModel(a.type):this.createFruitModel(a.type)
      if(a.type==='strawberry')obj.children[0].position.y-=.00496
      obj.position.fromArray(a.p);obj.quaternion.fromArray(a.q);obj.scale.fromArray(a.s)
      Object.assign(obj.userData,{radius:a.r,type:a.type,freeAccent:!!option?.freeAccent,isRosette:flower,isDecoration:!flower,flowerScale:a.s[0]})
      this.decoGroup.add(obj)
      if(flower)flowers++;else count++
    }
    if(flowers<this.data.order.rosettes)phase='pipe'
    else if(phase==='write'&&!this.decorationsReady())phase='deco'
    this.setData({phase,stages:this.buildStagesFor(phase),rosetteCount:flowers,decoCount:count,decoReady:this.decorationsReady(),
      tip:phase==='pipe'?'点蛋糕边缘挤花，留出中间写字':phase==='deco'?'从装饰盒选一种，再点蛋糕摆放':'写上祝福，准备交付'})
    if(phase==='write'&&art.wish){
      this.setData({wish:this.data.order.wish,wishMode:art.mode,wishBoard:art.board,wishInk:art.ink})
      await this.applyWish(false)
    }
  },
  decorationsReady(){
    const counts=placedDecorations(this.decoGroup)
    return this.data.order.decorations.every(it=>(counts[it.key]||0)>=it.count)
  },
  undoFlower(){
    if(this.data.phase!=='pipe'||this.data.pipeBusy||this.phaseTransition)return
    const obj=this.decoGroup.children.slice().reverse().find(i=>i.userData.isRosette)
    if(!obj)return wx.showToast({title:'点蛋糕先挤一朵花'})
    this.decoGroup.remove(obj)
    this.setData({rosetteCount:Math.max(0,this.data.rosetteCount-1)})
  },
  showCut(){require('../../runtime/souvenir.js').mark(wx,'cut');this.setData({cut:!this.data.cut})},
  shareWork(){
    require('../../runtime/souvenir.js').mark(wx,'shareTap')
    require('../../runtime/souvenir.js').share(require('../../runtime/platform.js').native,this.data.work,title=>wx.showToast({title}))
  },
  resultCard(score){
    const book=require('../../runtime/souvenir.js')
    const work=book.card(this)
    work.score=score
    this.setData({work,cut:false})
    this.pendingPortrait=work
    wx.feedback?.('finish')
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
    contact.restore(item)
    this.decoGroup.remove(item)
    disposeScene(item)
    this.setData({ decoReady:this.decorationsReady(),decoCount: Math.max(0, this.data.decoCount - 1) })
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

  onFinishDeco(approved) {
    if (this.data.phase !== 'deco' || this.data.pendingMaterial) return
    const counts = placedDecorations(this.decoGroup)
    for (const item of orders.normalizeOrder(this.data.order).decorations) {
      const missing = item.count - (counts[item.key] || 0)
      if(missing>0&&this.data.missingCost>getApp().globalData.save.coins){
        if(approved===true)continue
        return wx.confirm({title:'余额不足，仍然交付？',content:'缺少指定顶饰会扣分，并按完成度折价结算。也可以返回继续装饰。',confirmText:'继续题字',cancelText:'返回',success:r=>{
          if(r.confirm&&!this._disposed&&!this._hidden)this.onFinishDeco(true)
        }})
      }
      if (missing > 0) return wx.showToast({ title: '还差 ' + missing + ' 件' + item.name, icon: 'none' })
    }
    const match = recipe(this.creamLayers?.coat || this.data.creamColor)
    this.advancePhase({
      phase: 'write', wishLocation:'', wishBoard: match.board, wishStyle: match.style,
      stages: this.buildStagesFor('write'),
      tip: '选择落款位置和颜色，写好后点「写上祝福」'
    })
  },

  onWishInput(e) {
    this._wishRequest = (this._wishRequest || 0)+1
    this.setData({ wish: e.detail.value, wishApplying: false, wishLocation: e.detail.value.trim()===this.appliedWish?this.data.wishLocation:'' })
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
        this.wishPlane = new THREE.Mesh(new THREE.PlaneGeometry(.128,.035,40,10),
          new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthTest:true,depthWrite:false}))
        this.wishPlane.material.map.colorSpace = THREE.SRGBColorSpace
        this.chocolateBoard = new THREE.Mesh(new THREE.BoxGeometry(.132,.036,.007,40,1,1),
          new THREE.MeshStandardMaterial({color:0x513021,roughness:.46}))
        this.wishMount = new THREE.Group()
        this.wishMount.add(this.chocolateBoard,this.wishPlane)
        this.cake.add(this.wishMount)
      }
      const weight=Array.from(text).length>5?'':'bold '
      ctx.font = weight+'94px sans-serif'
      const size = Math.floor(94 * Math.min(1, 456 / Math.max(1, ctx.measureText(text).width)))
      ctx.font = weight + size + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      relief(ctx, this.wishPlane, text, inkColor, style)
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
      ctx.lineWidth = size<72?2:4
      ctx.lineJoin = 'round'
      ctx.strokeText(text, width / 2, height / 2 + 2)
      ctx.fillStyle = inkColor
      ctx.fillText(text, width / 2, height / 2 + 2)
      this.wishPlane.material.map.needsUpdate = true
      const textWidth=Math.min(.128,(ctx.measureText(text).width+14)*.00025)
      const wishLocation=fitWish(this,plaque,textWidth)
      this.chocolateBoard.material.color.set(board.edge)
      this.chocolateBoard.visible = plaque
      this.wishPlane.visible = true
      this.appliedWish = text
      this.setData({wishLocation,wishApplied:true})
      if (notify && wishLocation==='侧面') wx.showToast({ title: '顶面已满，祝福写在侧面', icon: 'none' })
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

    if(this.quick){
      if(this.appliedWish!==this.data.order.wish)return explain('请写上「'+this.data.order.wish+'」完成邀请')
      this.settled=true
      this.ensureWishVisible()
      this.resultCard(score)
      const save=getApp().globalData.save
      this.advancePhase({phase:'result',stages:this.buildStagesFor('result'),score,stars,coinsEarned:0,totalCoins:save.coins,
        scoreDetails:evaluation.details,rewardReason:'装饰练习只收藏作品，不消耗材料，也不发金币。',starterBonus:0,
        resultModalOpen:true,admireMode:false,resultModalLeaving:false,tip:'送给邻居的蛋糕做好了！'})
      return
    }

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
    if (!checkpoints.prepareSettlement(app.globalData.save) || !storage.save(save,wx.progress ? {
      kind:'finish',checkpoint:{...this.data,fruitLayers:this.fruitLayers,creamLayers:this.creamLayers,coatCoverage:this.coatCoverage},
      decorationCounts:placedDecorations(this.decoGroup),rosettes:this.data.rosetteCount||0,
      wish:this.appliedWish||'',defoam:this.defoamValue||0
    } : null)) {
      wx.showToast({ title: '未能保存成绩，请再点一次出品', icon: 'none' })
      return
    }
    this.settled = true
    app.globalData.save = save
    if(!wx.progress)try { wx.removeStorageSync('cake_studio_checkpoint') } catch (e) {}
    this.checkpoint = null

    // R12：出品前确保祝福挂在成品上并可见。原先若祝福在写完后被隐藏（清空输入、
    // 切阶段或转盘带动），出品与弹窗背景里就看不到祝福。
    this.ensureWishVisible()
    this.resultCard(score)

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
      tip: '出品完成！欣赏一下，再回店选下一单'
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

  // 结果卡与场景在同一屏幕合成。
  captureResultBackdrop() { return "" },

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
    if(this.quick)return this.onGoHome()
    if(wx.progress)return wx.progress.begin(this,()=>{if(!this._hidden)this.startNextOrder()})
    this.startNextOrder()
  },
  startNextOrder() {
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

