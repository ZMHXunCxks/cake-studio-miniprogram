const { configureRenderer } = require('./core/render-style.js')
const { loadKitchenAssets } = require('./core/kitchen-assets.js')
// 操作台：3D 场景 + 戚风工艺流程状态机
// 选胚 → 手动称料(用量硬校验) → 分蛋 → 蛋黄糊 → 打发蛋白 → 翻拌(消泡判定)
//       → 入模 → 烤胚 → 装花嘴 → 抹面(D6-8) → 挤花 → 装饰 → 写字
const THREE = require('./libs/three.js')
const adapter = require('./core/gl-adapter.js')
const { buildKitchen, COUNTER_TOP } = require('./core/scene-kitchen.js')
const { applyDecor, decorView, loadDecorTextures } = require('./core/scene-decor.js')
const { CREAM_COLORS, WISH_INKS, WISH_BOARDS, BASE_FRUITS, CATALOG, getItem, fillingItems, ownedItems, stockCount } = require('../../core/catalog.js')
const { updateBowlFill } = require('./core/bowl-fill.js')
const orders = require('../../core/orders.js')
const storage = require('../../core/storage.js')
const { ART_LAYOUT } = require('../../core/decor-positions.js')
const { disposeScene } = require('./core/dispose-scene.js')
const { loadFruitAtlas } = require('./core/fruit-models.js')
const { disposeWallTexture, applyWallTexture } = require('./core/wall-texture.js')
const { addSunPatch, addWallGlow } = require('./core/light-patch.js')
const { buildEnvironment } = require('./core/environment-map.js')
const { addPlant } = require('./core/plant-decor.js')

const CAKE_PHASE = /^(slice|fill[12]|coat|pipe$|deco$|write$|result$)/
const BOWL_PHASE = /^(separate|yolkMix|whip|foldReady|fold)$/
const PITCH_MIN = -.86
const PITCH_MAX = .60
const TOUCH_TAP_SLOP = 12

const RAW_SPONGE = 0xf2e2bd
const BAKED_SPONGE = 0xe0aa5e
const OVEN_DARK = 0x8a4418
const STIR_TARGET = Math.PI * 4
const DEFOAM_SPEED = 9

const RECIPE = [
  { key: 'flour', name: '面粉', target: 120, tol: 10, rate: 36, unit: 'g' },
  { key: 'milk', name: '牛奶', target: 60, tol: 6, rate: 30, unit: 'g' },
  { key: 'oil', name: '玉米油', target: 40, tol: 4, rate: 24, unit: 'g' },
  { key: 'eggs', name: '鸡蛋', target: 4, tol: 0, rate: 0, unit: '枚' }
]

// 包装上的名称贴图：底色与包装协调、文字高对比
const PACKAGE_LABELS = {
  flour: { text: '面粉', bg: '#f7f1e3', fg: '#7a4a21', w: 0.06, h: 0.032, pos: [0, 0.06, 0.026] },
  milk: { text: '牛奶', bg: '#2f6fb2', fg: '#ffffff', w: 0.042, h: 0.03, pos: [0, 0.052, 0.026] },
  oil: { text: '玉米油', bg: '#f2c14e', fg: '#5a3a12', w: 0.042, h: 0.026, pos: [0, 0.055, 0.028] },
  eggs: { text: '鸡蛋', bg: '#f3e6cf', fg: '#6b4a2a', w: 0.06, h: 0.024, pos: [0, 0.03, 0.034] }
}

const STREAM_COLORS = { flour: 0xfbf6ec, milk: 0xfdf8ee, oil: 0xe8b73c }

// 每种包装的"开口"局部坐标：料必须从这里出来，而不是从包装底部
const MOUTH_LOCAL = {
  flour: new THREE.Vector3(0, 0.132, 0),
  milk: new THREE.Vector3(0, 0.128, 0),
  oil: new THREE.Vector3(0, 0.122, 0)
}
const TILT_ANGLE = -1.1 // 倒入时倾斜约 63°，让瓶口朝向碗内

const SUB_STEP = { weigh: 1, separate: 2, yolkMix: 3, whip: 4, foldReady: 5, fold: 5 }
// Phases within one action (e.g. installing then tightening the nozzle) share a cue.
const PHASE_CUES = {
  weigh: '称料', separate: '分蛋', yolkMix: '拌蛋黄糊', whip: '打蛋白霜', foldReady: '翻拌面糊', fold: '翻拌面糊',
  bake: '烤蛋糕胚', baking: '烤蛋糕胚', nozzlePlace: '装花嘴', nozzleScrew: '装花嘴',
  slice: '切片组装', fill1Pipe: '切片组装', fill1Spread: '切片组装', fill1Fruit: '切片组装',
  fill2Pipe: '切片组装', fill2Spread: '切片组装', fill2Fruit: '切片组装',
  coatPipe: '外层抹面', coatSpread: '外层抹面', pipe: '挤奶油花', deco: '摆顶饰', write: '写祝福', result: '交单'
}
const STIR_PHASES = ['yolkMix', 'whip', 'fold']
const PHASE_FADE_MS = 300
const PHASE_CAMERA_MS = 1200

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

// 订单字段校验：合法 key + 必要字段，兼容没有 order 的旧 checkpoint 与损坏数据
const VALID_FRUIT_KEYS = ['plain'].concat(BASE_FRUITS.map(item => item.key), CATALOG.filter(item => item.cat === 'filling').map(item => item.key))
const VALID_PHASES = ['weigh', 'separate', 'yolkMix', 'whip', 'foldReady', 'fold',
  'bake', 'baking', 'nozzlePlace', 'nozzleScrew', 'slice',
  'fill1Pipe', 'fill1Spread', 'fill1Fruit', 'fill2Pipe', 'fill2Spread', 'fill2Fruit',
  'coatPipe', 'coatSpread', 'pipe', 'deco', 'write', 'result']

function isValidOrder(o) {
  return !!o && typeof o === 'object' &&
    VALID_FRUIT_KEYS.indexOf(o.fruit) >= 0 &&
    typeof o.fruitName === 'string' && o.fruitName.length > 0 && o.fruitName.length <= 16 &&
    CREAM_COLORS.some((c) => c.key === o.cream) &&
    typeof o.creamName === 'string' && o.creamName.length > 0 && o.creamName.length <= 16 &&
    typeof o.wish === 'string' && o.wish.length > 0 && o.wish.length <= 16 &&
    (o.fillings === undefined || (Array.isArray(o.fillings) && o.fillings.length <= 2 && o.fillings.every(item => item && VALID_FRUIT_KEYS.includes(item.key) && item.key !== 'plain' && typeof item.name === 'string' && Number.isInteger(item.count) && item.count > 0 && item.count <= 8))) &&
    (o.decorations === undefined || (Array.isArray(o.decorations) && o.decorations.length <= 3 && o.decorations.every(item => item && (item.key === 'candle' || CATALOG.some(product => product.key === item.key && product.cat !== 'env') || BASE_FRUITS.some(product => product.key === item.key)) && typeof item.name === 'string' && Number.isInteger(item.count) && item.count > 0 && item.count <= 8))) &&
    (o.rosettes === undefined || (Number.isInteger(o.rosettes) && o.rosettes >= 0 && o.rosettes <= 12))
}

// checkpoint 结构校验：phase 必须是合法阶段，recipe 必须是数组，避免恢复时报错
function isValidCheckpoint(cp) {
  if (!cp || typeof cp !== 'object') return false
  if (typeof cp.phase !== 'string' || VALID_PHASES.indexOf(cp.phase) < 0) return false
  if (cp.recipe !== undefined && !Array.isArray(cp.recipe)) return false
  return true
}

function freshRecipe() {
  return RECIPE.map((r) => Object.assign({}, r, { poured: 0, confirmed: false }))
}

function buildStages(phase) {
  const stages = [
    ['select', '选胚', []],
    ['prep', '备料', ['weigh', 'separate', 'yolkMix', 'whip', 'foldReady', 'fold']],
    ['bake', '烤胚', ['bake', 'baking']],
    ['nozzle', '装嘴', ['nozzlePlace', 'nozzleScrew']],
    ['assemble', '组装', ['slice', 'fill1Pipe', 'fill1Spread', 'fill1Fruit', 'fill2Pipe', 'fill2Spread', 'fill2Fruit']],
    ['spread', '抹面', ['coatPipe', 'coatSpread']],
    ['pipe', '挤花', ['pipe']],
    ['deco', '装饰', ['deco']],
    ['write', '写字', ['write']]
  ]
  let current = phase === 'result' ? stages.length : stages.findIndex((s) => s[2].indexOf(phase) >= 0)
  if (current < 0) current = 1
  return stages.map((s, i) => ({
    key: s[0], name: s[1], state: i < current ? 'done' : (i === current ? 'current' : 'locked')
  }))
}

function whipStageText(p) {
  if (p < 25) return '鱼眼大泡'
  if (p < 55) return '细腻泡沫'
  if (p < 80) return '湿性发泡（提起有弯钩）'
  return '硬性发泡（直立尖角，可以拌了）'
}

function pourFeedback(item) {
  if (!item || item.poured <= 0) return { text: '还没开始倒', cls: '' }
  const diff = item.poured - item.target
  if (item.unit === '枚') {
    if (diff === 0) return { text: '正好 4 枚', cls: 'ok' }
    return diff < 0 ? { text: '还差 ' + (-diff) + ' 枚', cls: 'warn' } : { text: '多了 ' + diff + ' 枚', cls: 'bad' }
  }
  if (Math.abs(diff) <= item.tol) return { text: '刚刚好', cls: 'ok' }
  if (diff < 0) return { text: '还差一点（差 ' + Math.round(-diff) + 'g）', cls: 'warn' }
  return { text: '倒多了（多 ' + Math.round(diff) + 'g）', cls: 'bad' }
}

Page(Object.assign(require('./assembly.js'), require('./finishing.js'), {
  data: {
    fps: '--',
    triangles: 0,
    ready: false,
    renderPaused: false,
    error: '',
    canvasRect: null,
    canvasWidth: '100%', canvasHeight: '100%',
    tip: '选一种原料，按住倒入，到目标重量就松手。',
    stages: buildStages('weigh'),
    phase: 'weigh',
    subStep: 1,
    recipe: freshRecipe(),
    currentKey: 'flour',
    currentTarget: 120,
    currentUnit: 'g',
    currentConfirmed: false,
    scaleWeight: 0,
    feedbackText: '还没开始倒',
    feedbackCls: '',
    pouring: false,
    eggsLeft: 4,
    stirProgress: 0,
    whipStage: '',
    defoam: 0,
    bakeProgress: 0,
    spreadProgress: 0,
    viewMode: false,
    viewPanelOpen: false,
    viewPreset: '',
    sliceCount: 0,
    layerBusy: false,
    fruitType: 'strawberry',
    fruitCount: 0,
    turnSpeed: 20,
    rosetteCount: 0,
    pipeBusy: false,
    decoCount: 0,
    decoType: 'strawberry',
    wish: '',
    wishInk: 'auto',
    wishBoard: 'cocoa',
    wishApplying: false,
    wishInks: WISH_INKS,
    wishBoards: WISH_BOARDS,
    decorPanelOpen: false,
    decorPlacementKey: '',
    orderDetailsOpen: false, scoreDetailsOpen: false, deductionSummary: '',
    pendingMaterial: null, transitionTitle: '', transitionFrom: '', transitionStage: '', paperZoom: false, paperVisible: false, orderBackdrop: '', paperTransform: 'none',
    environmentOptions: [],
    score: 0, scoreDetails: [], rewardReason: '', missingCost: 0, missingNames: '',
    stars: 0,
    coinsEarned: 0,
    starterBonus: 0,
    totalCoins: 0,
    level: 1,
    leveledUp: false,
    order: null,
    isDevtools: false,
    creamColor: 'white',
    cutting:false, reworking:false, appliedCream:'', materialNote:'', wishMode:'plaque',
    creamColors: [],
    fillingOptions: [],
    decoOptions: []
  },

  buildStagesFor(phase) {
    return buildStages(phase)
  },

  advancePhase(patch, from) {
    if (this.phaseTransition || this._disposed) return
    if (patch.phase && patch.phase !== this.data.phase && (this.data.viewPanelOpen || this.data.decorPanelOpen)) {
      this.setData({ viewPanelOpen: false, decorPanelOpen: false, decorPlacementKey: '', viewMode: false, viewPreset: '' }, () => {
        this.resizeCanvas(true).catch(error => console.warn('换步后恢复画布尺寸失败', error))
      })
    }
    const previous = from || PHASE_CUES[this.data.phase]
    const next = PHASE_CUES[patch.phase]
    const folding = this.data.phase === 'foldReady' && patch.phase === 'fold'
    const tightening = this.data.phase === 'nozzlePlace' && patch.phase === 'nozzleScrew'
    if (!next || (next === previous && !folding && !tightening) || !this.data.ready || this._hidden) return this.setData(patch)
    this.onTouchEnd({ type: 'touchcancel' })
    this.stopPour()
    const change = this.phaseTransition = { patch, committed: false }
    const reveal = () => {
      if (this.phaseTransition !== change || this._disposed) return
      this.setData({ transitionStage: 'in' })
      this.transitionTimer = setTimeout(() => this.finishPhaseTransition(), PHASE_FADE_MS)
    }
    if (tightening) {
      change.committed = true
      this.setData({ ...patch, transitionTitle: next, transitionStage: 'in' })
      this.transitionTimer = setTimeout(() => this.finishPhaseTransition(), PHASE_FADE_MS)
      return
    }
    this.setData({ transitionFrom: folding ? '蛋白霜已就绪' : (from || previous + '完成'), transitionTitle: next, transitionStage: 'out' })
    this.transitionTimer = setTimeout(() => {
      if (this.phaseTransition !== change || this._disposed) return
      change.committed = true
      this.setData({ ...patch, transitionStage: 'moving' }, () => {
        if (this.phaseTransition !== change || this._disposed) return
        this.resizeCanvas(true).then(() => {
          if (this.phaseTransition !== change || this._disposed) return
          this.frameWork(true, PHASE_CAMERA_MS)
          if (patch.phase === 'nozzlePlace') this.initAssembly().catch(() => {})
          this.transitionTimer = setTimeout(reveal, PHASE_CAMERA_MS)
        }).catch(error => {
          console.warn('换步后测量画布失败', error)
          this.frameWork(true, PHASE_CAMERA_MS)
          this.transitionTimer = setTimeout(reveal, PHASE_CAMERA_MS)
        })
      })
    }, PHASE_FADE_MS)
  },

  finishPhaseTransition(commit = true) {
    clearTimeout(this.transitionTimer)
    const change = this.phaseTransition
    this.phaseTransition = null
    if (this._disposed) return
    this.setData({ ...(commit && change && !change.committed ? change.patch : {}), transitionTitle: '', transitionStage: '' })
  },

  onOpenOrder() {
    if (this.data.orderDetailsOpen) return
    this.onTouchEnd({ type: 'touchcancel' })
    let orderBackdrop = ''
    try {
      // Read the rendered frame before hiding the native canvas, which sits above WebView filters on some phones.
      if (this.canvas?.toDataURL && this.webglRenderer) {
        this.contactShadows?.update()
    this.webglRenderer.render(this.scene, this.camera)
        orderBackdrop = this.canvas.toDataURL('image/jpeg', .46)
      }
    } catch (error) {}
    this.setData({ orderDetailsOpen: true, orderBackdrop, paperVisible: false, paperZoom: false, paperTransform: 'none' }, () => {
      const query = wx.createSelectorQuery().in(this)
      query.select('.order-line').boundingClientRect()
      query.select('.order-paper').boundingClientRect()
      query.exec(rects => {
        if (this._disposed || !this.data.orderDetailsOpen) return
        const [source, paper] = rects || []
        let transform = 'translateY(-25%) scale(.64)'
        if (source && paper && paper.width) {
          const x = source.left + source.width / 2 - paper.left - paper.width / 2
          const y = source.top + source.height / 2 - paper.top - paper.height / 2
          transform = 'translate(' + x + 'px,' + y + 'px) scale(.56) rotate(-1.5deg)'
        }
        this.setData({ paperTransform: transform, paperVisible: true }, () => {
          if (this._disposed || !this.data.orderDetailsOpen) return
          this.paperTimer = setTimeout(() => {
            if (!this._disposed && this.data.orderDetailsOpen) this.setData({ paperZoom: true, paperTransform: 'none' })
          }, 35)
        })
      })
    })
  },
  onOpenScore() { this.setData({ scoreDetailsOpen: true }) },
  onCloseSheet() {
    clearTimeout(this.paperTimer)
    this.setData({ orderDetailsOpen: false, scoreDetailsOpen: false, orderBackdrop: '', paperVisible: false })
  },
  onSheetTap() {},

  onLoad() {
    this._disposed = false
    // 读取上次未完成的进度，切后台/回微信都不应从头开始
    this.checkpoint = null
    let restoredOrder = null
    try {
      const raw = wx.getStorageSync('cake_studio_checkpoint')
      if (raw) {
        const cp = JSON.parse(raw)
        if (isValidCheckpoint(cp) && cp.phase !== 'result') {
          this.checkpoint = cp
          if (isValidOrder(cp.order)) restoredOrder = cp.order
        }
      }
    } catch (e) {}
    // 有原订单就恢复原订单，没有才新抽；退出/重进不再随机换要求
    this.setData({ order: orders.normalizeOrder(restoredOrder || this.createOrder()) })
    try {
      const sys = wx.getSystemInfoSync()
      this.setData({ isDevtools: sys.platform === 'devtools' })
    } catch (e) {}
    this.buildOptions()
  },

  onReady() {
    this._last = null
    this.initTimer = setTimeout(() => {
      this.initTimer = null
      if (!this._disposed) this.initGL()
    }, 80)
  },

  getCanvas(id) {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .in(this)
        .select(id)
        .node()
        .exec((res) => {
          const canvas = res && res[0] && res[0].node
          if (canvas) resolve(canvas)
          else reject(new Error('取不到 canvas 节点：' + id))
        })
    })
  },

  // 同时取画布节点与实际显示尺寸：模拟器画布不再是全屏，不能用窗口宽高做射线映射。
  // 注意：node() 返回的是 SelectorQuery，不能再链式 boundingClientRect；
  // 用 fields({node,size,rect}) 一次取回节点与矩形。
  getCanvasRect(id) {
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .in(this)
        .select(id)
        .fields({ node: true, size: true, rect: true })
        .exec((res) => {
          const info = res && res[0]
          const canvas = info && info.node
          if (canvas && info && info.width > 0 && info.height > 0) {
            resolve({ canvas, rect: info })
          } else {
            reject(new Error('取不到画布尺寸：' + id))
          }
        })
    })
  },

  async initGL() {
    try {
      adapter.patchGlobals()
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
      this.dpr = Math.min(info.pixelRatio || 2, 2)

      const { canvas, rect } = await this.getCanvasRect('#glcanvas')
      if (this._disposed) return
      // 画布实际尺寸（模拟器为中间区域，手机为全屏），触摸坐标与之一致
      this.width = rect.width
      this.height = rect.height

      const patchedCanvas = adapter.patchCanvas(canvas)
      this.canvas = patchedCanvas
      const gl = adapter.patchGL(patchedCanvas.getContext('webgl', {
        alpha: false, antialias: true, powerPreference: 'high-performance'
      }))
      if (!gl) throw new Error('WebGL 上下文创建失败：当前设备或基础库不支持 WebGL')

      this.gl = gl
      this.createRenderer()
      this.setData({ canvasRect: { width: this.width, height: this.height, dpr: this.dpr } })

      const assets = await loadKitchenAssets(this)
      if (this._disposed) return
      const ctx = buildKitchen(THREE)
      assets.install(ctx)
      this.contactShadows=ctx.contactShadows
      this.scene = ctx.scene
      // 环境反射：让玻璃、陶瓷、金属获得高光与反射
      if (this.webglRenderer) {
        this.envMap = buildEnvironment(this.webglRenderer)
        if (this.envMap) this.scene.environment = this.envMap
      }
      this.camera = ctx.camera
      this.turntable = ctx.turntable
      this.cake = ctx.cake
      this.oven = ctx.oven
      this.spongeMat = ctx.spongeMat
      this.sponge = ctx.sponge
      this.cakeCrustTexture = ctx.cakeCrustTexture
      this.cakeFallbackMap = ctx.cakeFallbackMap
      this.remainder = ctx.remainder
      this.pan = ctx.pan
      this.bowlA = ctx.bowlA
      this.bowlB = ctx.bowlB
      this.whisk = ctx.whisk
      this.whiskHome = ctx.whisk.position.clone()
      this.whiskHomeRot = ctx.whisk.rotation.clone()
      this.ingredients = ctx.ingredients
      this.bag = ctx.bag
      this.nozzle = ctx.nozzle
      this.walls = ctx.walls
      this.cameraHome = ctx.camera.position.clone()
      this.spatula = ctx.spatula
      this.spatulaHome = ctx.spatula.position.clone()
      this.spatulaHomeRot = ctx.spatula.rotation.clone()
      this.raycaster = new THREE.Raycaster()
      this.slices = ctx.slices
      this.fillings = ctx.fillings
      this.outer = ctx.outer
      this.SLICE_H = ctx.SLICE_H
      this.sliceAnims = []
      const crumbGeo = new THREE.BufferGeometry()
      crumbGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18*3),3))
      this.cutCrumbs = new THREE.Points(crumbGeo,new THREE.PointsMaterial({color:0xb98b4e,size:.0028}))
      this.cutCrumbs.frustumCulled=false;this.cutCrumbs.visible=false;this.scene.add(this.cutCrumbs)
      this.serrated = ctx.serrated
      this.serratedHome = ctx.serrated.position.clone()
      this.serratedHomeRot = ctx.serrated.rotation.clone()
      this.bagHome = ctx.bag.position.clone()
      this.bagHomeRot = ctx.bag.rotation.clone()
      this.resetRosetteMotion(true)
      // 挤花与装饰都挂在这里，随转盘一起转
      this.decoGroup = new THREE.Group()
      this.cake.add(this.decoGroup)
      // 店铺布置：商城买的环境商品会出现在厨房里
      this.decorGroup = new THREE.Group()
      this.scene.add(this.decorGroup)
      this.refreshDecor()
      this.camera.aspect = this.width / this.height
      this.camera.updateProjectionMatrix()

      this.camera.rotation.order = 'YXZ'
      this.camera.lookAt(ctx.target)
      this.baseYaw = this.yaw = this.camera.rotation.y
      this.basePitch = this.pitch = this.camera.rotation.x
      this.camera.updateMatrixWorld()
      this.canvasRect = rect
      // 镜头尺寸和朝向确定后再排布后墙，图片加载失败保留原墙。
      applyWallTexture(this, '/pages/kitchen/images/bakery-walls-v2.jpg')
      // 桌面窗光斑：独立叠加层，保证固定视角下可见
      this.sunPatch = addSunPatch(this.scene, COUNTER_TOP + 0.006)
      this.wallGlow = addWallGlow(this.scene, 4.4, 2.65, -1.497)
      addPlant(this).then((plant) => {
        if (plant && !this._disposed) this.plantDecor = plant
        else if (plant) plant.dispose()
      })
      loadFruitAtlas(this)
      loadDecorTextures(this, THREE)

      this.bowlA.contents.yolks.children.forEach((y) => { y.visible = false })

      // 记录每种原料在置物架上的"家"，倒完要放回去
      this.ingredientHomes = {}
      Object.keys(this.ingredients.items).forEach((k) => {
        this.ingredientHomes[k] = this.ingredients.items[k].position.clone()
      })

      // 倒入粒子流：一次 draw call，面粉是扩散粉尘、液体是连续液滴
      const PARTICLE_COUNT = 90
      this.particles = []
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        this.particles.push({
          t: Math.random(),
          speed: 1.2 + Math.random() * 0.8,
          ox: Math.random() - 0.5,
          oz: Math.random() - 0.5
        })
      }
      const particleGeo = new THREE.BufferGeometry()
      particleGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PARTICLE_COUNT * 3), 3))
      this.pourPoints = new THREE.Points(
        particleGeo,
        new THREE.PointsMaterial({ size: 0.006, transparent: true, depthWrite: false })
      )
      this.pourPoints.frustumCulled = false // 粒子每帧移动，不做包围球剔除
      this.pourPoints.visible = false
      this.scene.add(this.pourPoints)

      // 粒子贴图：中心实、边缘软的圆点，避免方形颗粒感
      try {
        const dotCanvas = await this.getCanvas('#tex-particle')
        if (this._disposed) return
        dotCanvas.width = 64
        dotCanvas.height = 64
        const dctx = dotCanvas.getContext('2d')
        const grad = dctx.createRadialGradient(32, 32, 2, 32, 32, 30)
        grad.addColorStop(0, 'rgba(255,255,255,1)')
        grad.addColorStop(0.6, 'rgba(255,255,255,0.85)')
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        dctx.fillStyle = grad
        dctx.fillRect(0, 0, 64, 64)
        const dotTexture = new THREE.CanvasTexture(dotCanvas)
        this.pourPoints.material.map = dotTexture
        this.pourPoints.material.needsUpdate = true
      } catch (e) {}

      if (this._disposed) return
      this.setData({ ready: true })
      this.startRenderLoop()

      // 包装名称贴图：用 2D canvas 画字，再贴到包装正面
      this.attachPackageLabels()
      if (this.checkpoint) await this.restoreCheckpoint()
      if (!this._disposed && this.data.phase === 'weigh') this.advancePhase({ phase: 'weigh' }, '蛋糕胚 · 圆形戚风')
    } catch (err) {
      if (!this._disposed) this.setData({ error: (err && err.message) ? err.message : String(err) })
    }
  },

  async attachPackageLabels() {
    const keys = Object.keys(PACKAGE_LABELS)
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]
      try {
        const canvas = await this.getCanvas('#tex-' + key)
        if (this._disposed) return
        const style = PACKAGE_LABELS[key]
        canvas.width = 256
        canvas.height = 128
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = style.bg
        ctx.fillRect(0, 0, 256, 128)
        ctx.strokeStyle = style.fg
        ctx.lineWidth = 5
        ctx.strokeRect(10, 10, 236, 108)
        ctx.fillStyle = style.fg
        ctx.font = 'bold 58px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(style.text, 128, 66)

        const texture = new THREE.CanvasTexture(canvas)
        if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
        const label = new THREE.Mesh(
          new THREE.PlaneGeometry(style.w, style.h),
          new THREE.MeshBasicMaterial({ map: texture, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        )
        label.position.set(style.pos[0], style.pos[1], style.pos[2] + 0.0015)
        this.ingredients.items[key].add(label)
      } catch (e) {
        // 单个标签失败不影响主流程
      }
    }
  },

  createRenderer() {
    this.webglRenderer = new THREE.WebGLRenderer({
      canvas: this.canvas, context: this.gl, antialias: true, alpha: false
    })
    configureRenderer(this.webglRenderer)
    this.webglRenderer.setPixelRatio(this.dpr)
    this.webglRenderer.setSize(this.width, this.height, false)
  },

  renderFrame() {
    if (!this.webglRenderer) return
    const layout = [this.data.phase, this.data.ready, this.data.decorPanelOpen, this.data.materialNote,
      !!this.data.appliedCream, !!this.data.fruitCount, !!this.data.decoCount,
      this.data.wishMode, this.data.currentConfirmed, this.data.starterBonus, this.data.leveledUp].join('|')
    if (this.canvasLayout !== layout) {
      this.canvasLayout = layout
      clearTimeout(this.resizeTimer)
      this.resizeTimer = setTimeout(() => {
        if (!this._disposed) this.resizeCanvas().catch(error => console.warn('更新画布尺寸失败', error))
      }, 60)
    }
    if (this.gl.isContextLost && this.gl.isContextLost()) {
      if (!this.contextLost) {
        this.contextLost = true
        this.setData({ renderPaused: true })
      }
      return
    }
    if (this.contextLost) {
      adapter.disposeRenderer(this.webglRenderer)
      this.createRenderer()
      this.contextLost = false
      this.setData({ renderPaused: false })
    }

    this.advanceCamera(Date.now())
    this.advanceStirMotion(Date.now())
    // 挤奶油/抹平时转盘慢转（真实抹面也是边转台边抹，背面才能涂到）；
    // 空闲时稍快，方便观赏；画圈搅拌时停住。
    if (!this.isStirPhase()) {
      // 组装阶段转速由玩家滑块控制（0 = 停转），空闲时固定速度
      const speed = this.data.phase === 'slice' || this.data.phase === 'result' || this.data.phase.endsWith('Fruit') ? 0 : this.isAssemblyPhase()
        ? this.data.turnSpeed * 0.0002
        : (this.isFinishingPhase() ? 0 : 0.010) // 挤花装饰点按时停转，避免点不准
      this.turntable.rotation.y += speed
    }

    // 倒入动画：拿起 → 瓶口对准碗上方 → 倾斜 → 粒子流出；松手放回置物架
    // Switching ingredients must keep the previous container's return motion alive.
    if(this.ingredientHomes) for(const [key,item] of Object.entries(this.ingredients.items)) {
      if(item===this.pourTarget)continue
      const home=this.ingredientHomes[key]
      item.position.lerp(home,.2);item.rotation.z*=.8
      if(item.position.distanceTo(home)<.001){item.position.copy(home);item.rotation.z=0}
      if(item.userData.cap)item.userData.cap.visible=true
    }
    if (this.pourTarget) {
      const pouring = !!this.pourTimer
      const key = this.pourKey
      if (this.pourTarget.userData.cap) this.pourTarget.userData.cap.visible = !pouring
      const home = this.ingredientHomes[key]
      const bowlPos = this.bowlA.group.position

      this.pourTarget.rotation.z += ((pouring ? TILT_ANGLE : 0) - this.pourTarget.rotation.z) * 0.2

      let targetPos = home
      if (pouring) {
        // 关键：先算倾斜后"瓶口"相对包装原点的偏移，再反推包装该放在哪，
        // 这样瓶口正好悬在碗上方，料从瓶口流出而不是瓶底
        const off = MOUTH_LOCAL[key].clone()
          .multiplyScalar(this.pourTarget.scale.x)
          .applyAxisAngle(new THREE.Vector3(0, 0, 1), this.pourTarget.rotation.z)
        targetPos = new THREE.Vector3(bowlPos.x, bowlPos.y + 0.24, bowlPos.z).sub(off)
      }
      this.pourTarget.position.lerp(targetPos, 0.2)

      this.pourPoints.visible = pouring
      if (pouring) this.updateParticles()
      if (!pouring && this.pourTarget.position.distanceTo(home) < 0.005) {
        this.pourTarget.position.copy(home)
        this.pourTarget.rotation.z = 0
        this.pourTarget = null
        this.pourPoints.visible = false
      }
    }

    if (this.cutMotion) this.advanceCut(Date.now())
    if (this.rework || (this.fruitDrops && this.fruitDrops.length)) this.advanceIngredients(Date.now())
    this.advanceLayers(Date.now())

    if (this.nozzleAnim) {
      const a = this.nozzleAnim
      const t = Math.min(1, (Date.now() - a.start) / a.duration)
      const ease = t * t * (3 - 2 * t)
      if (a.type === 'place') {
        this.nozzle.position.lerpVectors(a.from, a.to, ease)
      } else if (this.nozzlePivot) {
        this.nozzlePivot.rotation.x = ease * Math.PI * 4
      }
      if (t >= 1) {
        this.nozzleAnim = null
        a.onDone()
      }
    }

    if (this.creamStroke) this.advanceCreamStroke(Date.now())
    if (this.pipeMotion) this.advanceRosette(Date.now())
    else if (this.pipeQueue && this.pipeQueue.length) this.startRosette(Date.now())

    this.contactShadows?.update()
    this.webglRenderer.render(this.scene, this.camera)

    if (!this.data.isDevtools) return
    this._frames = (this._frames || 0) + 1
    const now = Date.now()
    if (!this._lastTs) this._lastTs = now
    const elapsed = now - this._lastTs
    if (elapsed >= 750) {
      const fps = Math.round((this._frames * 1000) / elapsed)
      const triangles = this.webglRenderer.info.render.triangles
      this._frames = 0
      this._lastTs = now
      if (fps !== this._lastFps || triangles !== this._lastTri) {
        this._lastFps = fps
        this._lastTri = triangles
        this.setData({ fps, triangles })
      }
    }
  },

  // 粒子流：起点实时取瓶口世界坐标，终点碗面，下落带加速度，落碗即消失（循环）
  updateParticles() {
    const key = this.pourKey
    const mouth = this.pourTarget.localToWorld(MOUTH_LOCAL[key].clone())
    const bowl = this.bowlA.group.position.clone()
    bowl.y += 0.05

    const now = Date.now()
    const dt = Math.min((now - (this._lastParticleTs || now)) / 1000, 0.05)
    this._lastParticleTs = now

    const isPowder = key === 'flour'
    const spread = isPowder ? 0.05 : 0.008
    const pos = this.pourPoints.geometry.attributes.position

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      p.t += dt * p.speed
      if (p.t > 1) p.t = 0
      const t = p.t
      // 面粉扩散、抖动明显；液滴收拢成细流
      const wobble = isPowder ? Math.sin(t * 18 + i) * 0.006 * t : 0
      pos.setXYZ(
        i,
        mouth.x + (bowl.x - mouth.x) * t + p.ox * spread * t + wobble,
        mouth.y + (bowl.y - mouth.y) * t * t,
        mouth.z + (bowl.z - mouth.z) * t + p.oz * spread * t
      )
    }
    pos.needsUpdate = true
  },

  // ---------- 手动称料 ----------
  currentItem() {
    return this.data.recipe.find((r) => r.key === this.data.currentKey)
  },

  syncWeighPanel(item, extra) {
    const fb = pourFeedback(item)
    this.setData(Object.assign({
      currentTarget: item.target,
      currentUnit: item.unit,
      currentConfirmed: item.confirmed,
      scaleWeight: Math.round(item.poured * 10) / 10,
      feedbackText: fb.text,
      feedbackCls: fb.cls
    }, extra || {}))
  },

  onSelectIngredient(e) {
    if (this.data.phase !== 'weigh') return
    this.stopPour()
    this.setData({ currentKey: e.currentTarget.dataset.key })
    this.syncWeighPanel(this.currentItem())
  },

  onPourStart() {
    const item = this.currentItem()
    if (this.data.phase !== 'weigh' || !item || item.confirmed || item.unit === '枚') return
    if (this.pourTimer) return

    this.pourKey = item.key
    this.pourTarget = this.ingredients.items[item.key]
    this.pourPoints.material.color.set(STREAM_COLORS[item.key] || 0xffffff)
    this.pourPoints.material.size = item.key === 'flour' ? 0.007 : 0.005
    this.setData({ pouring: true })

    let last = Date.now()
    this.pourTimer = setInterval(() => {
      const now = Date.now()
      const dt = (now - last) / 1000
      last = now
      const current = this.currentItem()
      if (!current) return this.stopPour()
      current.poured = Math.min(current.poured + current.rate * dt, current.target * 2)
      this.updatePourVisual(current)
      this.syncWeighPanel(current)
    }, 100)
  },

  onPourEnd() {
    this.stopPour()
  },

  stopPour() {
    if (this.pourTimer) {
      clearInterval(this.pourTimer)
      this.pourTimer = null
    }
    if (this.data.pouring) this.setData({ pouring: false })
  },

  updatePourVisual(item) {
    const mesh = this.bowlA.contents[item.key]
    if (!mesh) return
    const ratio = item.target > 0 ? item.poured / item.target : 0
    this.updateContainerLevel(item.key, ratio)
    mesh.visible = ratio > 0.02
    const s = clamp(0.3 + ratio * 0.7, 0.3, 1.25)
    if (item.key === 'flour') {
      mesh.scale.set(s, 0.42 * s, s)
    } else {
      mesh.scale.set(clamp(0.5 + ratio * 0.5, 0.5, 1.1), clamp(0.3 + ratio * 0.7, 0.3, 1.4), clamp(0.5 + ratio * 0.5, 0.5, 1.1))
    }
  },

  // 包装里的余量随倒入减少：液面/料位下降，底部保持不动
  updateContainerLevel(key, ratio) {
    const c = this.ingredients.contents && this.ingredients.contents[key]
    if (!c) return
    const level = clamp(1 - ratio * 0.85, 0.12, 1)
    c.mesh.scale.y = level
    c.mesh.position.y = c.bottom + (c.height * level) / 2
  },

  workView() {
    const phase = this.data.phase
    if (CAKE_PHASE.test(phase)) {
      const target = this.cake.getWorldPosition(new THREE.Vector3())
      const layer = phase.startsWith('fill1') ? 0 : phase.startsWith('fill2') ? 1 : -1
      if (layer >= 0) {
        // A moving slice can still be parked beside the cake when this stage starts.
        // Focus on its assembled top surface throughout the entire transition.
        target.copy(this.cake.localToWorld(new THREE.Vector3(0, this.SLICE_H * (layer + 1) + .004, 0)))
      } else {
        target.y += phase === 'slice' ? .075 : .108 * this.cake.scale.y
      }
      return {
        target,
        span: phase === 'slice' ? .83 : phase.startsWith('coat') ? .53 : .49,
        phi: phase.startsWith('coat') || phase === 'slice' ? 1.02 : .82,
        pitchLimits: [.38, 1.16],
        yawLimit: 1.26,
        minRadius: .47
      }
    }
    if (BOWL_PHASE.test(phase)) {
      const bowl = this.currentBowl().group
      const target = bowl.getWorldPosition(new THREE.Vector3())
      target.y += .051
      return { target, span: .48, phi: .85, pitchLimits: [.37, 1.06], yawLimit: .85, minRadius: .55 }
    }
    return null
  },

  frameWork(animate, duration = PHASE_CAMERA_MS) {
    if (!this.camera) return
    this.workOrbit = null
    this.viewHome = this.cameraHome
    const view = this.data.decorPanelOpen ? null : this.workView()
    const position = this.cameraHome.clone()
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.basePitch, this.baseYaw, 0, 'YXZ'))
    if (this.data.decorPanelOpen) {
      const preview = decorView(THREE, this.decorPreviewKey, getApp().globalData.save?.artPositions)
      position.copy(preview.position)
      this.viewHome = position.clone()
      rotation.setFromRotationMatrix(new THREE.Matrix4().lookAt(position, preview.target, this.camera.up))
    } else if (view) {
      const fit = view.span / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))
      const radius = Math.max(view.minRadius, fit / Math.min(1, this.camera.aspect))
      this.workOrbit = { view, sphere: new THREE.Spherical(radius, view.phi, .04) }
      position.setFromSpherical(this.workOrbit.sphere).add(view.target)
      rotation.setFromRotationMatrix(new THREE.Matrix4().lookAt(position, view.target, this.camera.up))
    }
    this.cameraPhase = this.data.phase
    this.cameraMove = animate ? {
      start: Date.now(), duration, from: this.camera.position.clone(), to: position,
      fromRotation: this.camera.quaternion.clone(), toRotation: rotation
    } : null
    if (!animate) {
      this.camera.position.copy(position)
      this.camera.quaternion.copy(rotation)
      this.yaw = this.camera.rotation.y
      this.pitch = this.camera.rotation.x
      this.camera.updateMatrixWorld()
    }
  },

  advanceCamera(now) {
    if (this.data.transitionStage === 'out') return
    if (this.cameraPhase !== this.data.phase) {
      this.frameWork(true)
      if (this.cameraPhase === 'nozzlePlace') this.initAssembly().catch(() => {})
    }
    const move = this.cameraMove
    if (move) {
      const progress = clamp((now - move.start) / move.duration, 0, 1)
      const ease = progress * progress * (3 - 2 * progress)
      this.camera.position.lerpVectors(move.from, move.to, ease)
      this.camera.quaternion.copy(move.fromRotation).slerp(move.toRotation, ease)
      this.yaw = this.camera.rotation.y
      this.pitch = this.camera.rotation.x
      if (progress === 1) this.cameraMove = null
    } else {
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    this.camera.updateMatrixWorld()
  },

  dragCamera(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    if (this.cameraPhase !== this.data.phase) this.frameWork(false)
    this.cameraMove = null
    if (this.workOrbit) {
      const { view, sphere } = this.workOrbit
      sphere.theta = clamp(sphere.theta - dx * .007, -view.yawLimit, view.yawLimit)
      sphere.phi = clamp(sphere.phi - dy * .007, ...view.pitchLimits)
      this.camera.position.setFromSpherical(sphere).add(view.target)
      this.camera.lookAt(view.target)
      this.yaw = this.camera.rotation.y
      this.pitch = this.camera.rotation.x
    } else {
      this.yaw = THREE.MathUtils.euclideanModulo(this.yaw - dx * .0045 + Math.PI, Math.PI * 2) - Math.PI
      this.pitch = clamp(this.pitch - dy * .0045, PITCH_MIN, PITCH_MAX)
      this.camera.position.copy(this.viewHome || this.cameraHome)
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    this.camera.updateMatrixWorld()
  },

  canvasTouch(e) {
    const t = e.touches && e.touches[0]
    if (!t) return null
    const rect = this.canvasRect || { left: 0, top: 0 }
    if (Number.isFinite(t.clientX) && Number.isFinite(t.clientY)) return { x: t.clientX - rect.left, y: t.clientY - rect.top }
    if (Number.isFinite(t.pageX) && Number.isFinite(t.pageY)) return { x: t.pageX - rect.left, y: t.pageY - rect.top }
    if (Number.isFinite(t.x) && Number.isFinite(t.y)) return { x: t.x, y: t.y }
    return null
  },

  onDiscard() {
    const item = this.currentItem()
    if (!item || this.data.phase !== 'weigh') return
    this.stopPour()
    item.poured = 0
    item.confirmed = false
    this.updateContainerLevel(item.key, 0)
    const mesh = this.bowlA.contents[item.key]
    if (mesh) mesh.visible = false
    this.syncWeighPanel(item)
    wx.showToast({ title: '已倒掉，重新称这份', icon: 'none' })
  },

  onAddEgg() {
    const item = this.currentItem()
    if (!item || item.unit !== '枚' || item.confirmed) return
    item.poured = Math.min(item.poured + 1, 8)
    this.syncWeighPanel(item)
  },

  onConfirmIngredient() {
    const item = this.currentItem()
    if (!item || item.confirmed || item.poured <= 0) return
    this.stopPour()

    // 硬校验：用量不足不能确认，否则后面会"带着错误烤成功"
    if (item.poured < item.target - item.tol) {
      const lack = Math.ceil(item.target - item.tol - item.poured)
      this.setData({
        feedbackText: '不足，至少还差 ' + lack + item.unit,
        feedbackCls: 'bad',
        tip: '' + item.name + '还差一点，补到目标用量再确认。'
      })
      wx.showToast({ title: item.name + '倒少了，不能确认', icon: 'none' })
      return
    }

    // 倒多超过目标 15% 同样不允许确认，必须倒掉重称
    if (item.poured > item.target * 1.15) {
      this.setData({
        feedbackText: '倒太多了（超过 15%），请倒掉重称',
        feedbackCls: 'bad',
        tip: item.name + '倒多了，点「倒掉重称」再量一次'
      })
      wx.showToast({ title: '倒太多了，请倒掉重称', icon: 'none' })
      return
    }

    item.confirmed = true
    this.updatePourVisual(item)

    const recipe = this.data.recipe.map((r) => r)
    const next = recipe.find((r) => !r.confirmed)
    const patch = { recipe }
    if (next) {
      patch.currentKey = next.key
      patch.tip = item.name + ' 已确认。接着称 ' + next.name
    } else {
      patch.phase = 'separate'
      patch.subStep = 2
      patch.stages = buildStages('separate')
      patch.tip = '材料称好了。逐枚点「磕鸡蛋」，蛋清进蛋白碗，蛋黄进蛋黄糊碗'
    }
    this.advancePhase(patch)
    if (next) this.syncWeighPanel(next)
  },

  // ---------- 分蛋 ----------
  onSeparateTap() {
    if (this.data.transitionTitle || this.data.phase !== 'separate') return
    const index = 4 - this.data.eggsLeft
    if (index >= 4) return

    this.ingredients.eggMeshes[index].visible = false
    this.bowlB.contents.whites.visible = true
    this.bowlA.contents.yolks.visible = true
    this.bowlA.contents.yolks.children[index].visible = true

    const eggsLeft = this.data.eggsLeft - 1
    const done = eggsLeft === 0
    this.stirAngle = 0
    this.advancePhase({
      eggsLeft,
      phase: done ? 'yolkMix' : 'separate',
      subStep: done ? 3 : 2,
      stirProgress: 0,
      tip: done
        ? '分蛋完成。在屏幕上画圈，把蛋黄、牛奶、油和面粉拌成均匀蛋黄糊'
        : '这枚分好了，再磕一枚。'
    })
  },

  // ---------- 画圈搅拌 ----------
  isStirPhase() {
    return STIR_PHASES.indexOf(this.data.phase) >= 0
  },

  currentBowl() {
    return ['whip', 'foldReady'].includes(this.data.phase) ? this.bowlB : this.bowlA
  },

  getScreenCenter(object3d) {
    const v = new THREE.Vector3()
    object3d.getWorldPosition(v)
    v.project(this.camera)
    return {
      x: (v.x * 0.5 + 0.5) * this.width,
      y: (-v.y * 0.5 + 0.5) * this.height
    }
  },

  addStirProgress(delta, radius, dt) {
    if (this.data.transitionTitle || radius < 24 || delta > 1.2 || delta <= 0) return

    if (this.data.phase === 'fold') {
      const speed = (delta / Math.max(dt, 1)) * 1000
      if (speed > DEFOAM_SPEED) {
        this.defoamValue = Math.min(40, (this.defoamValue || 0) + (speed - DEFOAM_SPEED) * 0.05)
        updateBowlFill(this.bowlA.contents.finalBatter, .063 - this.defoamValue * .00025)
        const now0 = Date.now()
        if (now0 - (this._lastDefoamUi || 0) > 300) {
          this._lastDefoamUi = now0
          this.setData({ defoam: Math.round(this.defoamValue) })
        }
      }
    }

    this._stirMotionAngle = (this._stirMotionAngle || 0) + delta
    this._lastStirAt = Date.now()
    this.stirAngle = (this.stirAngle || 0) + delta
    const p = Math.min(100, Math.round((this.stirAngle / STIR_TARGET) * 100))
    const now = Date.now()
    if (p !== this.data.stirProgress && now - (this._lastStirUi || 0) > 80) {
      this._lastStirUi = now
      const patch = { stirProgress: p }
      if (this.data.phase === 'whip') patch.whipStage = whipStageText(p)
      this.setData(patch)
      this.updateStirVisual(p)
    }
    if (p >= 100) this.completeStir()
  },

  updateStirVisual(p) {
    if (this.data.phase === 'yolkMix' && p >= 15) this.showYolkBatter()
    if (this.data.phase === 'whip') {
      const foam = this.bowlB.contents.foam
      this.bowlB.contents.whites.visible = false
      foam.visible = true
      updateBowlFill(foam, .029 + p / 100 * .037)
      this.bowlB.contents.peaks.position.y = foam.userData.fill.level
      const stiffness = Math.max(0, Math.min(1, (p - 54) / 46))
      this.bowlB.contents.peaks.visible = stiffness > 0
      this.bowlB.contents.peaks.scale.y = stiffness
    }
  },

  advanceStirMotion(now) {
    if (!this.whisk) return
    const folding=this.data.phase==='fold'||this.data.phase==='foldReady'
    for(const child of this.whisk.children)if(child.name==='fold-tool')child.visible=folding;else if(child.userData.whiskOnly)child.visible=!folding
    if (!this.isStirPhase() && this.data.phase !== 'foldReady') {
      this.whisk.position.copy(this.whiskHome)
      this.whisk.rotation.copy(this.whiskHomeRot)
      return
    }
    const bowl = this.currentBowl()
    const foam = this.data.phase === 'whip' || this.data.phase === 'foldReady'
    const content = foam ? bowl.contents.foam : this.data.phase === 'fold' ? bowl.contents.finalBatter : bowl.contents.yolkBatter
    const strength = Math.max(0, 1 - (now - (this._lastStirAt || 0)) / 300)
    const angle = this._stirMotionAngle || 0
    const level = content.userData.fill?.level || .045
    const immersion=this.data.phase==='foldReady' ? .002 : .022
    this.whisk.position.copy(bowl.group.position).add(new THREE.Vector3(Math.cos(angle) * .035, level - immersion, Math.sin(angle) * .03))
    this.whisk.rotation.set(Math.sin(angle) * .15, angle * 1.5, Math.cos(angle) * .15)
    if (strength > 0) updateBowlFill(content, level, angle, strength)
  },

  showYolkBatter() {
    const contents = this.bowlA.contents
    for (const key of ['flour', 'milk', 'oil', 'yolks']) contents[key].visible = false
    contents.yolkBatter.visible = true
  },

  completeStir() {
    if (this.data.transitionTitle) return
    const phase = this.data.phase
    this.stirAngle = 0

    if (phase === 'yolkMix') {
      this.showYolkBatter()
      this.advancePhase({
        phase: 'whip',
        subStep: 4,
        stirProgress: 0,
        whipStage: whipStageText(0),
        tip: '在蛋白碗里画圈至硬性发泡，拖动碗外可调整视角'
      })
      return
    }

    if (phase === 'whip') {
      this.updateStirVisual(100)
      this.advancePhase({
        phase: 'foldReady',
        subStep: 5,
        stirProgress: 0,
        tip: '蛋白霜直立尖角，打发到位。点下方按钮把它拌入蛋黄糊'
      })
      return
    }

    if (phase === 'fold') {
      const loss = Math.round(this.defoamValue || 0)
      this.bowlA.contents.finalBatter.visible = false
      this.cake.visible = true
      this.pan.visible = true
      this.setCakeAppearance(false)
      // 消泡惩罚延续到成品：整个蛋糕长不高
      this.cake.scale.y = 1 - (loss / 100) * 0.6
      this.advancePhase({
        phase: 'bake',
        stirProgress: 0,
        stages: buildStages('bake'),
        tip: loss > 3
          ? '面糊已入模，但消泡 ' + loss + '%，蛋糕会偏矮。点「开始烤胚」'
          : '面糊装好模了，可以进烤箱了。'
      })
    }
  },

  onFoldTap() {
    if (this.data.transitionTitle || this.data.phase !== 'foldReady') return
    ;['whites', 'foam', 'peaks'].forEach((k) => { this.bowlB.contents[k].visible = false })
    this.bowlA.contents.yolkBatter.visible = false
    this.bowlA.contents.finalBatter.visible = true
    this.stirAngle = 0
    this._stirMotionAngle = 0
    this._lastStirAt = 0
    this.defoamValue = 0
    this.advancePhase({
      phase: 'fold',
      stirProgress: 0,
      defoam: 0,
      tip: '在碗里轻轻画圈翻拌，动作太快会消泡'
    })
  },

  setCakeAppearance(baked) {
    const map = baked ? (this.cakeCrustTexture || this.cakeFallbackMap) : null
    const color = baked ? (this.cakeCrustTexture ? 0xffffff : BAKED_SPONGE) : RAW_SPONGE
    for (const material of [this.spongeMat, this.sponge.material]) {
      material.map = map
      material.color.setHex(color)
      material.needsUpdate = true
    }
  },

  // ---------- 烤胚 ----------
  onBake() {
    if (this.data.transitionTitle || this.data.phase !== 'bake') return
    this.cake.visible = false
    this.oven.glowMat.color.set(0xffb45e)
    this.oven.lampMat.color.set(0xffa02a)
    this.advancePhase({
      phase: 'baking',
      bakeProgress: 0,
      tip: '烘烤中：蛋糕在烤箱里慢慢长高，出炉后会变成金黄色'
    })
    let progress = 0
    this.bakeTimer = setInterval(() => {
      progress += 10
      if (progress >= 100) this.finishBake()
      else this.setData({ bakeProgress: progress })
    }, 500)
  },

  finishBake() {
    if (this.bakeTimer) {
      clearInterval(this.bakeTimer)
      this.bakeTimer = null
    }
    this.cake.visible = true
    this.sponge.visible = true
    this.remainder.visible = false
    this.slices.forEach(slice => { slice.visible = false })
    this.pan.visible = false
    this.setCakeAppearance(true)
    this.oven.glowMat.color.set(OVEN_DARK)
    this.oven.lampMat.color.set(0x6fdc8c)
    this.advancePhase({
      phase: 'nozzlePlace',
      bakeProgress: 100,
      stages: buildStages('nozzlePlace'),
      tip: '出炉脱模！先给裱花袋装花嘴：点「放入花嘴」'
    })
  },

  // ---------- 装花嘴：放入 → 旋紧（装进袋子坐标系，保证同轴不脱节） ----------
  onNozzlePlace() {
    if (this.data.transitionTitle || this.data.phase !== 'nozzlePlace' || this.nozzleAnim) return
    const target = this.bag.localToWorld(new THREE.Vector3(0.004, 0, 0))
    this.nozzleAnim = {
      type: 'place',
      from: this.nozzle.position.clone(),
      to: target,
      start: Date.now(),
      duration: 900,
      onDone: () => {
        // 关键：把花嘴挂到袋子的局部坐标系下，轴向与袋身一致
        const pivot = new THREE.Group()
        pivot.position.set(0.004, 0, 0)
        this.bag.add(pivot)
        pivot.add(this.nozzle)
        this.nozzle.position.set(0, 0, 0)
        this.nozzle.rotation.set(0, 0, Math.PI / 2)
        this.nozzlePivot = pivot
        this.advancePhase({ phase: 'nozzleScrew', tip: '花嘴已套进袋口，点「旋紧」固定' })
      }
    }
  },

  onNozzleScrew() {
    if (this.data.transitionTitle || this.data.phase !== 'nozzleScrew' || this.nozzleAnim) return
    this.nozzleAnim = {
      type: 'screw',
      start: Date.now(),
      duration: 1000,
      onDone: () => {
        this.nozzleAttached = true
        this.advancePhase({
          phase: 'slice',
          sliceCount: 0,
          stages: buildStages('slice'),
          tip: '花嘴装好了。先用锯齿刀把蛋糕横切成三片：点「切第一刀」'
        })
      }
    }
  },

  onToggleViewMode() {
    if (this.data.viewPanelOpen) return this.onResetView()
    this.onOpenViews()
  },

  onOpenViews() {
    if (!this.data.ready || !this.camera || this.data.transitionTitle) return
    if (this.data.viewPanelOpen) return this.onResetView()
    this.onTouchEnd({ type: 'touchcancel' })
    if (this.data.pendingMaterial) this.onCancelPurchase()
    this.setData({ viewMode: true, viewPanelOpen: true, viewPreset: '', decorPanelOpen: false }, () => {
      this.resizeCanvas(true).then(() => {
        if (this.data.viewPanelOpen && !this.data.viewPreset) this.setViewPreset('wide')
      }).catch(error => console.warn('更新全景画布尺寸失败', error))
    })
  },

  onChooseView(e) {
    const preset = e.currentTarget.dataset.view
    if (preset === 'work') return this.onResetView()
    this.setViewPreset(preset)
  },

  setViewPreset(preset) {
    if (!this.camera || !['wide', 'front', 'left', 'right', 'top'].includes(preset)) return
    const view = this.workView()
    const target = this.cake.visible
      ? this.cake.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, .08, 0))
      : view ? view.target.clone() : new THREE.Vector3(0, .9, 0)
    const angles = {
      wide: [1.15, .98, .45], front: [.68, 1.02, 0],
      left: [.72, 1.02, -.9], right: [.72, 1.02, .9], top: [.76, .32, 0]
    }
    const [radius, phi, theta] = angles[preset]
    const sphere = new THREE.Spherical(radius, phi, theta)
    this.workOrbit = { view: { target, yawLimit: Math.PI, pitchLimits: [.25, 1.35] }, sphere }
    this.cameraMove = null
    this.cameraPhase = this.data.phase
    this.camera.position.setFromSpherical(sphere).add(target)
    this.camera.lookAt(target)
    this.camera.updateMatrixWorld()
    this.yaw = this.camera.rotation.y
    this.pitch = this.camera.rotation.x
    this.setData({ viewMode: true, viewPanelOpen: true, viewPreset: preset })
  },

  onTurnSpeedChange(e) {
    this.setData({ turnSpeed: e.detail.value })
  },

  onLockedTap() {
    wx.showToast({ title: '抹面及之后的步骤在 D6-8 开放', icon: 'none' })
  },

  saveCheckpoint() {
    if (this.data.phase === 'result') return // 已结算单不再保存，防止恢复后重复发奖
    try {
      wx.setStorageSync('cake_studio_checkpoint', JSON.stringify({
        phase: this.data.phase,
        recipe: this.data.recipe,
        eggsLeft: this.data.eggsLeft,
        sliceCount: this.data.sliceCount,
        turnSpeed: this.data.turnSpeed,
        creamLayers: this.creamLayers, fruitLayers: this.fruitLayers,
        coatCoverage:this.coatCoverage, order: this.data.order
      }))
    } catch (e) {}
  },

  // 恢复到最近一道工序的起点（工序内的涂抹/水果细节重来，但不整单重置）
  async restoreCheckpoint() {
    const cp = this.checkpoint
    if (!isValidCheckpoint(cp) || cp.phase === 'weigh' || cp.phase === 'result') return
    if (isValidOrder(cp.order)) this.setData({ order: orders.normalizeOrder(cp.order) })
    let phase = cp.phase
    const revision = this.workRevision
    const validColor = key => CREAM_COLORS.find(c => c.key === key)
    this.creamLayers = {}
    this.fruitLayers = [{},{}]
    const recipe = Array.isArray(cp.recipe) ? cp.recipe : freshRecipe()
    recipe.forEach((r) => {
      if (r && r.confirmed && this.bowlA.contents[r.key]) this.bowlA.contents[r.key].visible = true
    })

    const clearBowls = () => {
      ;[this.bowlA, this.bowlB].forEach((b) => {
        Object.keys(b.contents).forEach((k) => { b.contents[k].visible = false })
      })
    }
    const bakeCake = () => {
      this.cake.visible = true
      this.sponge.visible = true
      this.remainder.visible = false
      this.slices.forEach(slice => { slice.visible = false })
      this.pan.visible = false
      this.setCakeAppearance(true)
    }
    const attachNozzle = () => {
      if (this.nozzlePivot) return
      const pivot = new THREE.Group()
      pivot.position.set(0.004, 0, 0)
      this.bag.add(pivot)
      pivot.add(this.nozzle)
      this.nozzle.position.set(0, 0, 0)
      this.nozzle.rotation.set(0, 0, Math.PI / 2)
      this.nozzlePivot = pivot
      this.nozzleAttached = true
    }
    const solidFilling = (i) => {
      this.fitLayer(i+1,orders.normalizeOrder(this.data.order).fillings.length > 0)
      const f = this.fillings[i]
      f.ridge.visible = false
      const key = 'fill'+(i+1)
      const color = validColor(cp.creamLayers && cp.creamLayers[key]) || validColor(this.data.order.cream)
      this.creamLayers[key] = color.key
      f.smooth.material.color.set(color.value)
      const record = cp.fruitLayers && cp.fruitLayers[i] || {}
      for (const fruit of VALID_FRUIT_KEYS) {
        if (Number.isFinite(record[fruit]) && record[fruit] > 0) this.fruitLayers[i][fruit] = Math.min(40, record[fruit])
      }
      f.smooth.material.alphaMap = null
      f.smooth.material.transparent = false
      f.smooth.material.alphaTest = 0
      f.smooth.visible = true
    }

    if (['separate', 'yolkMix', 'whip', 'foldReady', 'fold'].indexOf(phase) >= 0) {
      this.setData({
        recipe, phase: 'separate', subStep: 2, eggsLeft: 4,
        tip: '已恢复上次进度：材料已称好，从分蛋继续'
      })
      return
    }

    if (phase === 'bake' || phase === 'baking') {
      clearBowls()
      this.cake.visible = true
      this.pan.visible = true
      this.setCakeAppearance(false)
      this.setData({
        recipe, phase: 'bake', stages: buildStages('bake'),
        tip: '已恢复上次进度：面糊已入模，点「开始烤胚」'
      })
      return
    }

    // 切片及以后：蛋糕已烤好、花嘴已装好
    clearBowls()
    bakeCake()
    attachNozzle()

    if (['nozzlePlace', 'nozzleScrew', 'slice'].indexOf(phase) >= 0) {
      const count = cp.phase === 'slice' && Number.isInteger(cp.sliceCount) ? Math.max(0,Math.min(1,cp.sliceCount)) : 0
      if(count===1){
        this.sponge.visible = false
        this.remainder.visible = true
        this.slices.forEach(slice => { slice.visible = false })
        this.slices[2].visible = true
        const slice=this.slices[2];this.scene.attach(slice);slice.position.set(.34,COUNTER_TOP+this.SLICE_H/2+.001,.30)
      }
      this.setData({
        recipe, phase: 'slice', sliceCount: count, cutting:false, stages: buildStages('slice'),
        tip: count ? '已恢复第一刀，继续切第二刀' : '已恢复上次进度：蛋糕已烤好，从切片继续'
      })
      return
    }

    await this.initAssembly()
    if (this._disposed || revision!==this.workRevision) return
    this.sponge.visible = false
    this.remainder.visible = false
    this.slices.forEach(slice => { slice.visible = true })
    // Older saves only stored the order, so rebuild layers whose actual ingredients are unknown.
    if (/^(fill2|coat|pipe$|deco$|write$)/.test(phase) && (!cp.creamLayers || !cp.fruitLayers)) phase='fill1Pipe'
    // 组装阶段：先按"已切三片"恢复，再按层固化已完成的夹心
    const parkSlice = (i, x) => {
      const s = this.slices[i]
      this.scene.attach(s)
      s.position.set(x, 0.9 + this.SLICE_H / 2, 0.3)
    }

    if (['pipe','deco','write'].includes(phase)) {
      const color = validColor(cp.creamLayers && cp.creamLayers.coat) || validColor(this.data.order.cream)
      this.creamLayers.coat = color.key
      this.creamColorValue = color.value
      this.coatCoverage = cp.coatCoverage || 85
      this.outer.lip.visible = true
      solidFilling(0)
      solidFilling(1)
      ;[this.outer.side, this.outer.top].forEach((o) => {
        o.ridge.visible = false
        o.smooth.material.color.set(color.value)
        o.smooth.material.alphaMap = null
        o.smooth.material.transparent = false
        o.smooth.material.alphaTest = 0
        o.smooth.visible = true
      })
      this.resetRosetteMotion(false)
      this.setData({
        recipe, creamColor:color.key, phase: 'pipe', stages: buildStages('pipe'),
        tip: '已恢复上次进度：外层已抹平，可以挤花了'
      })
      return
    }

    if (phase.indexOf('coat') === 0) {
      solidFilling(0)
      solidFilling(1)
      this.setData({ recipe, phase: 'coatPipe', stages: buildStages('coatPipe') })
      this.beginPipeStage('coatPipe')
      this.setData({ tip: '已恢复上次进度：两层夹心已完成，从挤外层奶油继续' })
      return
    }

    if (phase.indexOf('fill2') === 0) {
      parkSlice(2, 0.34)
      solidFilling(0)
      this.setData({ recipe, phase: 'fill2Pipe', stages: buildStages('fill2Pipe') })
      this.beginPipeStage('fill2Pipe')
      this.setData({ tip: '已恢复上次进度：第一层夹心已完成，从第二层继续' })
      return
    }

    parkSlice(1, -0.34)
    parkSlice(2, 0.34)
    this.setData({ recipe, phase: 'fill1Pipe', stages: buildStages('fill1Pipe') })
    this.beginPipeStage('fill1Pipe')
    this.setData({ tip: '已恢复上次进度：已切三片，从第一层夹心继续' })
  },

  onRestart() {
    const hadViewPanel = this.data.viewPanelOpen
    this.cancelCut()
    this.finishPhaseTransition(false)
    clearTimeout(this.paperTimer)
    this.settled = false
    if (this.data.pendingMaterial) this.onCancelPurchase()
    this.workRevision = (this.workRevision || 0)+1
    this.wishBearing = null
    try { wx.removeStorageSync('cake_studio_checkpoint') } catch (e) {}
    this.checkpoint = null
    Object.keys(this.ingredients.contents || {}).forEach((k) => this.updateContainerLevel(k, 0))
    if (this.bakeTimer) {
      clearInterval(this.bakeTimer)
      this.bakeTimer = null
    }
    this.stopPour()
    this.pourTarget = null
    if (this.pourPoints) this.pourPoints.visible = false
    Object.keys(this.ingredients.items).forEach((k) => {
      const g = this.ingredients.items[k]
      g.position.copy(this.ingredientHomes[k])
      g.rotation.set(0, 0, 0)
    })
    ;[this.bowlA, this.bowlB].forEach((bowl) => {
      Object.keys(bowl.contents).forEach((k) => {
        bowl.contents[k].visible = false
        bowl.contents[k].scale.set(1, 1, 1)
      })
    })
    this.bowlA.contents.yolks.children.forEach((y) => { y.visible = false })
    this.ingredients.eggMeshes.forEach((egg) => { egg.visible = true })
    this.cake.visible = false
    this.pan.visible = true
    this.sponge.visible = true
    this.remainder.visible = false
    this.slices.forEach(slice => { slice.visible = false })
    this.setCakeAppearance(false)
    this.sponge.scale.set(1, 1, 1)
    this.sponge.position.y = 0.07
    this.oven.glowMat.color.set(OVEN_DARK)
    this.oven.lampMat.color.set(0x777770)
    this.nozzleAttached = false
    this.nozzleAnim = null
    if (this.nozzlePivot) {
      this.bag.remove(this.nozzlePivot)
      this.nozzlePivot = null
    }
    this.scene.add(this.nozzle)
    this.nozzle.position.set(0.8, COUNTER_TOP + 0.01, 0.32)
    this.nozzle.rotation.set(0, 0, Math.PI / 2)
    this.stirAngle = 0
    this._stirMotionAngle = 0
    this._lastStirAt = 0
    this.defoamValue = 0
    this.cameraMove = this.cutMotion = this.rework = null
    this.fruitDrops = []
    this.creamLayers = {}
    this.appliedWish = ''
    this._wishRequest = (this._wishRequest || 0)+1
    this.cameraPhase = null
    this.workOrbit = null
    this.camera.position.copy(this.cameraHome)
    this.yaw = this.baseYaw
    this.pitch = this.basePitch
    this.resetRosetteMotion(true)
    this.cake.scale.y = 1
    if (this.decoGroup) {
      disposeScene(this.decoGroup)
      this.decoGroup.clear()
    }
    if (this.wishPlane) this.wishPlane.visible = false
    if (this.chocolateBoard) this.chocolateBoard.visible = false
    this.outer.lip.visible = false
    this.fruitLayers = null
    this.coatCoverage = null
    this.slices.forEach((s, i) => {
      if (i>0) this.fitLayer(i,false)
      this.cake.add(s) // 切下的片可能在 scene 下，重做时统一挂回蛋糕
      s.position.set(0, this.SLICE_H * (i + 0.5), 0)
    })
    this.fillings.forEach((f) => {
      f.ridge.visible = false
      f.smooth.visible = false
      disposeScene(f.fruits)
      f.fruits.clear()
    })
    ;[this.outer.side, this.outer.top].forEach((o) => {
      o.ridge.visible = false
      o.smooth.visible = false
    })
    this.sliceAnims = []
    this.covered = {}
    this.fruitCount = 0
    if (this.asmMasks) {
      ;['discRidge', 'discSmooth', 'sideRidge', 'sideSmooth'].forEach((k) => this.clearMask(k))
    }
    this.serrated.position.copy(this.serratedHome)
    this.serrated.rotation.copy(this.serratedHomeRot)
    this.spatula.position.copy(this.spatulaHome)
    this.spatula.rotation.copy(this.spatulaHomeRot)
    this.setData({
      phase: 'weigh',
      subStep: 1,
      stages: buildStages('weigh'),
      recipe: freshRecipe(),
      currentKey: 'flour',
      scaleWeight: 0,
      eggsLeft: 4,
      stirProgress: 0,
      whipStage: '',
      defoam: 0,
      bakeProgress: 0,
      spreadProgress: 0,
      decorPanelOpen: false, decorPlacementKey: '', orderDetailsOpen: false, scoreDetailsOpen: false, transitionTitle: '', orderBackdrop: '', wishInk: 'auto', wishBoard: 'cocoa', wishApplying: false,
      viewMode: false, cutting:false, reworking:false, appliedCream:'', materialNote:'', wishMode:'plaque', creamColor:'white', fruitType:'strawberry',
      viewPanelOpen: false, viewPreset: '',
      sliceCount: 0,
      layerBusy: false,
      fruitCount: 0,
      rosetteCount: 0,
      pipeBusy: false,
      decoCount: 0,
      wish: '', starterBonus: 0,
      tip: '选一种原料，按住倒入，到目标重量就松手。'
    }, () => {
      if (hadViewPanel) this.resizeCanvas().catch(error => console.warn('重做后恢复画布尺寸失败', error))
    })
    this.syncWeighPanel(this.currentItem())
    this.advancePhase({ phase: 'weigh' }, '蛋糕胚 · 圆形戚风')
  },

  // ---------- 触摸 ----------
  onTouchStart(e) {
    if (this.data.pendingMaterial || this.data.transitionTitle || this.data.orderDetailsOpen || this.data.scoreDetailsOpen) return
    if (this.data.layerBusy) {
      wx.showToast({ title: '蛋糕片正在落位，请稍后再挤奶油', icon: 'none' })
      return
    }
    const t = this.canvasTouch(e)
    if (!t || !this.camera) return
    this._last = {x:t.x,y:t.y}
    this.gesture = null
    if (this.cameraPhase !== this.data.phase || this.cameraMove) this.frameWork(false)
    if (this.data.decorPanelOpen) {
      this.gesture = { kind: this.data.decorPlacementKey ? 'decorPlace' : 'view', start: { x: t.x, y: t.y }, phase: this.data.phase }
      return
    }
    if (CAKE_PHASE.test(this.data.phase)) {
      const assembly = this.isAssemblyPhase()
      const tapOnly = this.data.phase.endsWith('Fruit') || ['pipe','deco'].includes(this.data.phase)
      const hit = !this.data.viewMode && (assembly ? this.assemblyHit(t) : tapOnly && this.finishingHit(t))
      this.gesture = {kind:hit ? (tapOnly ? 'tap' : 'paint') : 'view',start:{x:t.x,y:t.y},phase:this.data.phase}
      if (this.gesture.kind==='paint') this.assemblyTouch(t)
      return
    }
    if (this.isStirPhase()) {
      const bowl = this.currentBowl()
      this.stirCenter = bowl ? this.getScreenCenter(bowl.group) : { x: this.width / 2, y: this.height / 2 }
      const rim = bowl.group.localToWorld(new THREE.Vector3(.11, .058, 0)).project(this.camera)
      const radius = Math.max(66, Math.min(this.width * .32, Math.abs((rim.x * .5 + .5) * this.width - this.stirCenter.x) + 20))
      if (Math.hypot(t.x-this.stirCenter.x,t.y-this.stirCenter.y)>radius) {
        this.gesture = {kind:'view',phase:this.data.phase}
        return
      }
      this.stirPhase = this.data.phase
      this._lastAngle = Math.atan2(t.y - this.stirCenter.y, t.x - this.stirCenter.x)
      this._lastStirTs = Date.now()
    }
  },

  onTouchMove(e) {
    if (this.data.pendingMaterial || this.data.transitionTitle || this.data.orderDetailsOpen || this.data.scoreDetailsOpen) return
    const t = this.canvasTouch(e)
    if (!t || !this._last || !this.camera) return

    if (this.gesture) {
      const g = this.gesture
      if (g.phase !== this.data.phase) return
      if (g.kind === 'decorPlace' && Math.hypot(t.x-g.start.x,t.y-g.start.y)>TOUCH_TAP_SLOP) g.kind = 'view'
      if (g.kind==='tap' && Math.hypot(t.x-g.start.x,t.y-g.start.y)>TOUCH_TAP_SLOP) g.kind='view'
      if (g.kind==='view' && this.isAssemblyPhase() && !this.data.viewMode &&
          Math.hypot(t.x-g.start.x,t.y-g.start.y)<=28 && this.assemblyHit(t)) g.kind='paint'
      if (g.kind==='paint') this.assemblyTouch(t)
      if (g.kind==='view') this.dragCamera(t.x-this._last.x,t.y-this._last.y)
      this._last = {x:t.x,y:t.y}
      return
    }

    if (this.isStirPhase()) {
      if (!this.stirCenter || this.stirPhase !== this.data.phase) return
      const dx = t.x - this.stirCenter.x
      const dy = t.y - this.stirCenter.y
      const radius = Math.sqrt(dx * dx + dy * dy)
      const angle = Math.atan2(dy, dx)
      let delta = angle - this._lastAngle
      if (delta > Math.PI) delta -= Math.PI * 2
      if (delta < -Math.PI) delta += Math.PI * 2
      this._lastAngle = angle
      this._last = { x: t.x, y: t.y }
      const now = Date.now()
      const dt = now - (this._lastStirTs || now)
      this._lastStirTs = now
      this.addStirProgress(Math.abs(delta), radius, dt)
      return
    }

    const dx = t.x - this._last.x
    const dy = t.y - this._last.y
    this._last = { x: t.x, y: t.y }
    this.dragCamera(dx,dy)
  },

  onTouchEnd(e) {
    const g = this.gesture
    if (this.creamStroke) this.creamStroke.release = Date.now()
    if (g && g.kind==='tap' && g.phase===this.data.phase && (!e || e.type!=='touchcancel')) {
      if (this.isAssemblyPhase()) this.assemblyTouch(g.start)
      else this.finishingTouch(g.start)
    }
    if (g && g.kind === 'decorPlace' && g.phase === this.data.phase && e?.type !== 'touchcancel') this.placeDecorAt(g.start)
    this.gesture = this._last = this.stirCenter = null
  },

  onResetView() {
    if (!this.camera) return
    this.onTouchEnd({ type: 'touchcancel' })
    const hadPanel = this.data.viewPanelOpen || this.data.decorPanelOpen
    const finish = () => {
      if (hadPanel) this.resizeCanvas(true).then(() => this.frameWork(false)).catch(error => console.warn('恢复操作画布尺寸失败', error))
      else this.frameWork(false)
    }
    if (this.data.viewMode || this.data.decorPanelOpen || hadPanel) {
      this.setData({ viewMode: false, decorPanelOpen: false, decorPlacementKey: '', viewPanelOpen: false, viewPreset: '' }, finish)
    } else finish()
    if (!this.contextLost && this.data.renderPaused) this.setData({ renderPaused: false })
    this.startRenderLoop()
  },

  startRenderLoop() {
    if (!this.webglRenderer || this.stopLoop || this._hidden || this._disposed) return
    this.stopLoop = adapter.createLoop(this.canvas, () => {
      try {
        this.renderFrame()
      } catch (error) {
        this.lastRenderError = error.stack || error.message
        this.stopLoop()
        this.stopLoop = null
        console.error('操作台渲染失败', error)
        this.setData({ renderPaused: true })
      }
    })
  },

  onResize() {
    if (this.webglRenderer) this.resizeCanvas().catch(error => console.warn('更新操作台尺寸失败', error))
  },

  async resizeCanvas(deferFrame = false) {
    const rect = await new Promise(resolve => wx.createSelectorQuery().in(this).select('.canvas-viewport').boundingClientRect().exec(result => resolve(result[0])))
    if (this._disposed || !this.webglRenderer || !rect || !rect.width || !rect.height) return
    this.canvasRect = rect
    if (this.width === rect.width && this.height === rect.height) return
    this.width = rect.width
    this.height = rect.height
    this.setData({ canvasWidth: rect.width + 'px', canvasHeight: rect.height + 'px' })
    this.webglRenderer.setSize(this.width, this.height, false)
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    const move = this.cameraMove
    if (!deferFrame && this.data.transitionStage !== 'out') {
      this.frameWork(!!move || !!this.data.transitionTitle, move ? Math.max(1, move.duration - (Date.now() - move.start)) : PHASE_CAMERA_MS)
    }
    this.setData({ canvasRect: { width: this.width, height: this.height, dpr: this.dpr } })
  },

  onUnload() {
    this.cancelCut()
    this.finishPhaseTransition()
    // 从操作台直接返回会销毁页面，onHide 不保证触发；销毁前保存未结算单
    this.saveCheckpoint()
    this.dispose()
  },

  onHide() {
    this._hidden = true
    if (this.data.pendingMaterial) this.onCancelPurchase()
    this.cancelCut()
    this.finishPhaseTransition()
    this.onTouchEnd({ type: 'touchcancel' })
    // 只停帧、存进度，不做任何状态重置；回来自动接着做
    this.saveCheckpoint()
    if (this.stopLoop) {
      this.stopLoop()
      this.stopLoop = null
    }
    this.stopPour()
  },

  onShow() {
    this._hidden = false
    this.startRenderLoop()
    this.onResize()
    // 从商城回来：刷新布置与可选购材料
    if (this.decorGroup) this.refreshDecor()
    this.buildOptions()
  },

  onOpenDecor() {
    if (!this.data.ready) return
    if (this.data.pendingMaterial) this.onCancelPurchase()
    if (this.data.decorPanelOpen) return this.onResetView()
    this.onTouchEnd({ type: 'touchcancel' })
    this.decorPreviewKey = null
    this.setData({ decorPanelOpen: true, decorPlacementKey: '', viewMode: false, viewPanelOpen: false, viewPreset: '' }, () => {
      this.resizeCanvas(true).then(() => this.frameWork(true)).catch(error => console.warn('布置预览画布尺寸失败', error))
    })
  },

  onPreviewDecor(e) {
    const key = e.currentTarget.dataset.key
    if (!this.data.environmentOptions.some(item => item.key === key && item.on)) return
    this.decorPreviewKey = key
    this.setData({ decorPlacementKey: '' })
    this.frameWork(true)
  },

  onSelectDecorPosition(e) {
    const key = e.currentTarget.dataset.key
    if (!this.data.decorPanelOpen || !this.data.environmentOptions.some(item => item.key === key && item.on && item.movable)) return
    this.onTouchEnd({ type: 'touchcancel' })
    const selecting = this.data.decorPlacementKey !== key
    this.decorPreviewKey = key
    this.setData({ decorPlacementKey: selecting ? key : '' })
    this.frameWork(true)
  },

  placeDecorAt(t) {
    const key = this.data.decorPlacementKey
    if (!key || !this.walls?.[0] || !this.camera || !this.raycaster) return
    this.scene.updateMatrixWorld(true)
    this.camera.updateMatrixWorld()
    this.raycaster.setFromCamera(new THREE.Vector2(t.x / this.width * 2 - 1, 1 - t.y / this.height * 2), this.camera)
    const hit = this.raycaster.intersectObject(this.walls[0])[0]
    if (!hit) return wx.showToast({ title: '请点后墙空白处', icon: 'none' })
    const app = getApp()
    const result = storage.setArtPosition(app.globalData.save || {}, key, Number(hit.point.x.toFixed(3)), Number(hit.point.y.toFixed(3)))
    if (result.error) return wx.showToast({ title: result.error, icon: 'none' })
    app.globalData.save = result.save
    this.setData({ decorPlacementKey: '' })
    this.refreshDecor()
    this.frameWork(true)
    wx.showToast({ title: '挂画位置已保存', icon: 'none' })
  },

  onToggleDecor(e) {
    const app = getApp()
    const next = storage.toggleEnvironment(app.globalData.save || {}, e.currentTarget.dataset.key)
    if (!next) {
      wx.showToast({ title: '未能保存布置，请重试', icon: 'none' })
      return
    }
    app.globalData.save = next
    if (this.data.decorPlacementKey === e.currentTarget.dataset.key) this.setData({ decorPlacementKey: '' })
    this.decorPreviewKey = next.envOn[e.currentTarget.dataset.key] ? e.currentTarget.dataset.key : null
    this.refreshDecor(() => {
      this.resizeCanvas(true).then(() => this.frameWork(true)).catch(error => console.warn('布置更新后测量画布失败', error))
    })
  },

  refreshDecor(afterUpdate) {
    const save = getApp().globalData.save || {}
    const environmentOptions = storage.environmentOptions(save).map(item => ({ ...item, movable: !!ART_LAYOUT[item.key] }))
    const active = {}
    for (const item of environmentOptions) active[item.key] = item.on
    const positions = save.artPositions || {}
    const layout = JSON.stringify([active, positions])
    if (this.environmentLayout !== layout) {
      applyDecor(THREE, this.decorGroup, active, this.decorTextures, this.kitchenAssets, positions)
      this.environmentLayout = layout
    }
    this.setData({ environmentOptions }, () => {
      if (typeof afterUpdate === 'function') afterUpdate()
    })
  },

  selectMaterial(key, options, field) {
    const option = options.find(item => item.key === key)
    if (!option || this.data.pendingMaterial || this.data.transitionTitle) return
    if (option.owned) return this.setData({ [field]: key })
    const item = getItem(key)
    if (!item) return
    this.purchaseContext = { key, field, phase: this.data.phase, revision: this.workRevision }
    this.onTouchEnd({ type: 'touchcancel' })
    this.setData({ pendingMaterial: { name: item.name, price: item.price, consumable: item.cat === 'filling', balance: getApp().globalData.save.coins } })
  },

  onCancelPurchase() {
    this.purchaseContext = null
    this.setData({ pendingMaterial: null })
  },

  onConfirmPurchase() {
    const choice = this.purchaseContext
    if (!choice) return
    this.onCancelPurchase()
    if (this._disposed || this._hidden || this.data.phase !== choice.phase || this.workRevision !== choice.revision) return
    const app = getApp()
    const result = storage.purchase(app.globalData.save, choice.key)
    if (result.error) return wx.showToast({ title: result.error, icon: 'none' })
    app.globalData.save = result.save
    this.buildOptions()
    this.setData({ [choice.field]: choice.key })
    wx.showToast({ title: '已选好，点蛋糕放上去', icon: 'none' })
  },

  buildOptions() {
    const save = getApp().globalData.save || {}
    const order = orders.normalizeOrder(this.data.order)
    if (!order) return
    const allFillings = fillingItems(save)
    const fillingOptions = order.fillings.map(item => ({ ...item, quantity: getItem(item.key)?.cat === 'filling' ? stockCount(save, item.key) : null, price: getItem(item.key)?.price || 0, owned: allFillings.some(product => product.key === item.key) }))
    const decoOptions = order.decorations.map(item => ({ ...item, price: getItem(item.key)?.price || 0, owned: item.key === 'candle' || allFillings.some(product => product.key === item.key) || (getItem(item.key)?.cat !== 'filling' && (save.owned || []).includes(item.key)) }))
    const missing = orders.missingItems(order, save)
    this.setData({
      order, fillingOptions, decoOptions, creamColors: CREAM_COLORS,
      fruitType: fillingOptions.find(item => item.key === this.data.fruitType && item.owned)?.key || fillingOptions.find(item => item.owned)?.key || '',
      decoType: decoOptions.find(item => item.key === this.data.decoType && item.owned)?.key || decoOptions.find(item => item.owned)?.key || '',
      missingCost: missing.reduce((sum, item) => sum + item.price, 0),
      missingNames: missing.map(item => item.name).join('、')
    })
  },

  onSelectCreamColor(e) {
    const key = e.currentTarget.dataset.key
    const color = CREAM_COLORS.find((c) => c.key === key)
    if (!color || !this.data.phase.endsWith('Pipe') || this.data.reworking) return
    if (this.data.appliedCream && this.data.appliedCream !== key) {
      this.setData({materialNote:'先刮净本层奶油，再换颜色重新挤'})
      return
    }
    this.setData({creamColor:key, materialNote:''})
  },

  dispose() {
    this._disposed = true
    clearTimeout(this.paperTimer)
    clearTimeout(this.transitionTimer)
    clearTimeout(this.resizeTimer)
    if (this.initTimer) {
      clearTimeout(this.initTimer)
      this.initTimer = null
    }
    this.stopPour()
    disposeWallTexture(this)
    if (this.sunPatch) {
      this.sunPatch.dispose()
      this.sunPatch = null
    }
    if (this.wallGlow) {
      this.wallGlow.dispose()
      this.wallGlow = null
    }
    if (this.envMap) {
      this.envMap.dispose()
      this.envMap = null
    }
    if (this.plantDecor) {
      this.plantDecor.dispose()
      this.plantDecor = null
    }
    const retainedTextures = [this.fruitAtlas, ...Object.values(this.decorTextures || {})].filter(Boolean)
    if (this.bakeTimer) {
      clearInterval(this.bakeTimer)
      this.bakeTimer = null
    }
    if (this.stopLoop) {
      this.stopLoop()
      this.stopLoop = null
    }
    if (this.scene) {
      const disposed = disposeScene(this.scene, true)
      for (const texture of retainedTextures) {
        if (!disposed.has(texture)) texture.dispose()
      }
      this.scene = null
    }
    if (this.kitchenAssets) { this.kitchenAssets.dispose(); this.kitchenAssets = null }
    this.fruitAtlas = null
    this.decorTextures = null
    if (this.webglRenderer) {
      try { adapter.disposeRenderer(this.webglRenderer) } catch (e) {}
      this.webglRenderer = null
    }
  }
}))
