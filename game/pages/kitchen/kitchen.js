const { wx, getApp, Page } = require('../../runtime/platform.js')
const checkpoints = require('../../core/checkpoint.js')
const { configureRenderer } = require('./core/render-style.js')
const { loadKitchenAssets } = require('./core/kitchen-assets.js')
// 操作台：3D 场景 + 戚风工艺流程状态机
// 选胚 → 手动称料(用量硬校验) → 分蛋 → 蛋黄糊 → 打发蛋白 → 翻拌(消泡判定)
//       → 入模 → 烤胚 → 装花嘴 → 抹面(D6-8) → 挤花 → 装饰 → 写字
const THREE = require('./libs/three.js')
const adapter = require('./core/gl-adapter.js')
const { buildKitchen, COUNTER_TOP, COUNTER_Z, addCounterFrontRoundover } = require('./core/scene-kitchen.js')
const { applyDecor, decorView, loadDecorTextures } = require('./core/scene-decor.js')
const { colors: creamChoices } = require('./core/cream-style.js')
const { CREAM_COLORS, WISH_INKS, WISH_BOARDS, BASE_FRUITS, CATALOG, getItem, fillingItems, ownedItems, stockCount } = require('../../core/catalog.js')
const { updateBowlFill } = require('./core/bowl-fill.js')
const orders = require('../../core/orders.js')
const storage = require('../../core/storage.js')
const { ART_LAYOUT, artTransform, canPlaceArt } = require('../../core/decor-positions.js')
const { disposeScene } = require('./core/dispose-scene.js')
const { loadFruitAtlas, createFruitModel } = require('./core/fruit-models.js')
const { applyFloorTexture } = require('./core/bakery-room.js')
const { disposeWallTexture, applyWallTexture } = require('./core/wall-texture.js')
const { addSunPatch, addWallGlow } = require('./core/light-patch.js')
const { wallPointFromTouch, slideAlongWall, tabAt, legal, across, escapeOverlap } = require('./core/wall-hit.js')
const { buildEnvironment } = require('./core/environment-map.js')
const { addPlant } = require('./core/plant-decor.js')
const { loadWoodMaterial, loadKraftMaterial, unifyMaterials, attachShelfLabels } = require('./core/material-kit.js')

const CAKE_PHASE = /^(slice|fill[12]|coat|pipe$|deco$|write$|result$)/
const BOWL_PHASE = /^(separate|yolkMix|whip|foldReady|fold)$/
const PITCH_MIN = -.86
const PITCH_MAX = .60
// 全屋视角：相机停在屋内前右角高处，看向对角。房间范围 x∈[-2.6,2.6]、z∈[-1.5,3.1]、y∈[0,2.85]，
// 机位留在屋内；转动时走原地环视（不设 workOrbit），因此镜头不会穿墙。
const ROOM_VIEW_HOME = new THREE.Vector3(2.0, 2.3, 2.85)
const ROOM_VIEW_TARGET = new THREE.Vector3(-0.8, 1.0, -0.6)
const TOUCH_TAP_SLOP = 12
// R11：按住连挤的间隔。手指按住顶面不动时，按这个间隔自动挤出下一朵。
const PIPE_HOLD_MS = 210

const RAW_SPONGE = 0xf2e2bd
const BAKED_SPONGE = 0xe0aa5e
const OVEN_DARK = 0x1c0e07
// R6 烤箱灯光渐变的两端颜色。炉内发光与状态灯各自一组，烘烤时从暗端插值到亮端。
// 第三轮：原暗端 0x8a4418 本身就偏亮，亮端又隔着一层深色门玻璃，实测「亮了看不出来」。
// 暗端压到近黑、亮端提到暖白，并让门玻璃同步变通透、门外加光晕、台面加暖光斑。
const OVEN_GLOW_DARK = new THREE.Color(OVEN_DARK)
const OVEN_GLOW_LIT = new THREE.Color(0xffe2a6)
const OVEN_LAMP_DARK = new THREE.Color(0x5c584e)
const OVEN_LAMP_LIT = new THREE.Color(0xffb52e)
// 门玻璃：暗态几乎不透明（挡住炉内），亮态接近全透，炉内暖光才能真的透出来。
const OVEN_GLASS_OPACITY_DARK = .38
const OVEN_GLASS_OPACITY_LIT = .06
// 门光晕 / 台面暖光斑的最大不透明度（加色混合，只在烘烤时出现）
const OVEN_HALO_OPACITY = .62
const OVEN_POOL_OPACITY = .42
// 烘烤总时长（10 次 × 500ms），灯光渐变与它同步，避免独立定时器造成不同步。
const BAKE_MS = 5000
const OVEN_FADE_MS = 900
const STIR_TARGET = Math.PI * 4
const DEFOAM_SPEED = 9
// R1/R3：单枚鸡蛋按 50g 折算到秤读数。配方目标值与容差仍按「枚」计数，不改。
const EGG_GRAMS = 50

const RECIPE = [
  { key: 'flour', name: '低筋面粉', target: 120, tol: 10, rate: 36, unit: 'g' },
  { key: 'sugar', name: '细砂糖', target: 60, tol: 6, rate: 30, unit: 'g' },
  { key: 'milk', name: '牛奶', target: 60, tol: 6, rate: 30, unit: 'g' },
  { key: 'oil', name: '玉米油', target: 40, tol: 4, rate: 24, unit: 'g' },
  { key: 'eggs', name: '鸡蛋', target: 4, tol: 0, rate: 0, unit: '枚' }
]

// 包装上的名称贴图由 core/material-kit.js 的 attachShelfLabels 负责（按包围盒贴正面），
// 这里不再保留写死坐标的第二套标签数据。

const STREAM_COLORS = { flour: 0xfbf6ec, sugar: 0xffffff, milk: 0xfdf8ee, oil: 0xe8b73c }

// 每种包装的"开口"局部坐标：料必须从这里出来，而不是从包装底部
const MOUTH_LOCAL = {
  flour: new THREE.Vector3(0, 0.132, 0),
  sugar: new THREE.Vector3(0, 0.104, 0),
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
const PHASE_CAMERA_MS = 1200
// 第四轮任务四：临时触摸诊断开关（排查「第二层夹心不能挤奶油」）。
// 排查完成后必须整体删除：本常量、noteDebug 方法、data.debugLine 字段、
// wxml 里的 .debug-line 节点与样式、以及各触摸入口的 noteDebug 调用。
// 已完成第四轮任务四排查，先关闭诊断显示；排查代码本体留待后续整体删除。
const DEBUG_TOUCH = false
// 任务二：模具内面糊液面上涨时，生胚高度（实测 0.155m），用于算液柱落点。
const BATTER_CAKE_H = .155

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

// 订单字段校验：合法 key + 必要字段，兼容没有 order 的旧 checkpoint 与损坏数据
const VALID_FRUIT_KEYS = ['plain'].concat(BASE_FRUITS.map(item => item.key), CATALOG.filter(item => item.cat === 'filling').map(item => item.key))
const VALID_PHASES = ['weigh', 'separate', 'yolkMix', 'whip', 'foldReady', 'fold',
  'bake', 'baking', 'nozzlePlace', 'nozzleScrew', 'slice',
  'fill1Pipe', 'fill1Spread', 'fill1Fruit', 'fill2Pipe', 'fill2Spread', 'fill2Fruit',
  'coatPipe', 'coatSpread', 'pipe', 'deco', 'write', 'result']

// 断点恢复重建夹心材料时用的落点。存档只保存每层每种材料的数量，不保存摆放坐标，
// 所以恢复时按同心环确定性排布：环半径 0.0235、每环 6×环数 个点，
// 保证任意两件间距 ≥ 0.023（placeFruit 的防重叠阈值）且都在 0.14 半径内。
const FILLING_RING_STEP = 0.0235
const FILLING_RING_COUNT = 5
const FILLING_SLOT_COUNT = 1 + 3 * FILLING_RING_COUNT * (FILLING_RING_COUNT + 1)
const FILLING_REST_Y = -0.0032 // 光滑奶油面相对水果组的高度 -0.002，再减去 placeFruit 的 0.0012 嵌入

function fillingSlot(index) {
  if (index <= 0) return [0, 0]
  let ring = 1
  let used = 1
  while (ring <= FILLING_RING_COUNT && used + 6 * ring <= index) {
    used += 6 * ring
    ring++
  }
  const perRing = 6 * ring
  const angle = ((index - used) / perRing) * Math.PI * 2
  const radius = FILLING_RING_STEP * ring
  return [Math.cos(angle) * radius, Math.sin(angle) * radius]
}

function isValidOrder(o) {
  return !!o && typeof o === 'object' &&
    VALID_FRUIT_KEYS.indexOf(o.fruit) >= 0 &&
    typeof o.fruitName === 'string' && o.fruitName.length > 0 && o.fruitName.length <= 16 &&
    CREAM_COLORS.some((c) => c.key === o.cream) &&
    typeof o.creamName === 'string' && o.creamName.length > 0 && o.creamName.length <= 16 &&
    typeof o.wish === 'string' && o.wish.length > 0 && o.wish.length <= 16 &&
    (o.fillings === undefined || (Array.isArray(o.fillings) && o.fillings.length <= 3 && o.fillings.every(item => item && VALID_FRUIT_KEYS.includes(item.key) && item.key !== 'plain' && typeof item.name === 'string' && Number.isInteger(item.count) && item.count > 0 && item.count <= 8))) &&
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

// 旧存档兼容：N7 之前只有 4 种材料（无细砂糖）。恢复时按 RECIPE 补齐缺失项，
// 缺失项视为未称（poured 0 / confirmed false），这样旧存档若仍停在称料阶段，
// 玩家会把缺的糖称完；已过称料阶段的旧存档不会被追认，也不会改动评分。
function normalizeRecipe(recipe) {
  const source = Array.isArray(recipe) ? recipe.filter(item => item && typeof item.key === 'string') : []
  const known = new Map(source.map(item => [item.key, item]))
  return RECIPE.map((base) => {
    const saved = known.get(base.key)
    if (!saved) return Object.assign({}, base, { poured: 0, confirmed: false })
    return Object.assign({}, base, {
      poured: Number.isFinite(saved.poured) ? saved.poured : 0,
      confirmed: saved.confirmed === true
    })
  })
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

// N7 蛋白分三次加糖：鱼眼泡 / 细腻 / 湿性 三个节点各撒一次。
// 返回已撒的次数（0~3），用于驱动蛋白碗里糖堆的减少。
const SUGAR_NODES = [25, 55, 80]
function sugarAdditions(p) {
  return SUGAR_NODES.filter(node => p >= node).length
}

// N7 油奶乳化：后蛋法要求玉米油 + 牛奶先搅到乳化（发白、不分层），再加蛋黄和面粉。
// 搅拌进度低于此值时只显示油奶两样，超过后蛋黄糊成形。
const EMULSIFY_UNTIL = 34

function pourFeedback(item) {
  if (!item || item.poured <= 0) return { text: '还没开始倒', cls: '' }
  const diff = item.poured - item.target
  if (item.unit === '枚') {
    if (diff === 0) return { text: '正好 4 枚', cls: 'ok' }
    return diff < 0 ? { text: '还差 ' + (-diff) + ' 枚', cls: 'warn' } : { text: '多了 ' + diff + ' 枚', cls: 'bad' }
  }
  if (Math.abs(diff) <= item.tol) return { text: '刚刚好', cls: 'ok' }
  if (diff < 0) return { text: '还没到，继续倒', cls: 'warn' }
  return { text: '倒多了，请重称', cls: 'bad' }
}

function weighPanelData(item) {
  const fb = pourFeedback(item)
  const gramsPerUnit = item.unit === '枚' ? EGG_GRAMS : 1
  return {
    currentTarget: item.target,
    currentUnit: item.unit,
    currentConfirmed: item.confirmed,
    scaleWeight: Math.round(item.poured * gramsPerUnit),
    scaleTargetGrams: Math.round(item.target * gramsPerUnit * 10) / 10,
    scaleIsEgg: item.unit === '枚',
    feedbackText: fb.text,
    feedbackCls: fb.cls
  }
}

function freshWeighState() {
  const recipe = freshRecipe()
  const flour = recipe.find(item => item.key === 'flour')
  return { recipe, currentKey: flour.key, ...weighPanelData(flour) }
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
    ...freshWeighState(),
    pouring: false,
    liveScale: false,
    eggsLeft: 4,
    stirProgress: 0,
    whipStage: '',
    sugarNote: '',
    preheating: false,
    cooling: false,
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
    decorPlacementKey: '', decorMiddleView: false,
    orderDetailsOpen: false, scoreDetailsOpen: false, deductionSummary: '',
    pendingMaterial: null, debugLine: '', paperZoom: false, paperVisible: false, orderBackdrop: '', paperTransform: 'none',
    environmentOptions: [],
    score: 0, scoreDetails: [], rewardReason: '', missingCost: 0, missingNames: '',
    stars: 0,
    coinsEarned: 0,
    starterBonus: 0,
    totalCoins: 0,
    level: 1,
    leveledUp: false,
    // 完成弹窗：resultModalOpen 控制「恭喜」弹窗，admireMode 为关闭后的欣赏模式。
    // resultBackdrop 是弹窗期间顶替原生 canvas 的截帧背景（原生 canvas 层级高于普通 view，会盖住弹窗卡片）
    resultModalOpen: false, resultModalLeaving: false, admireMode: false, resultBackdrop: '',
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
    const next = PHASE_CUES[patch.phase]
    // 只要阶段真的变了就播镜头动作。子步骤（切片 → 夹第一层奶油等）两边的工序标题相同，
    // 以前按标题名判断会被当成“没换阶段”直接 setData，面板一换、画布高度瞬间变化，看起来就是跳。
    // 唯一例外：开始烘烤（bake → baking）面板不变，镜头也不用动。
    const samePhase = !patch.phase || patch.phase === this.data.phase
    if (!next || samePhase || patch.phase === 'baking' || !this.data.ready || this._hidden) return this.setData(patch)
    this.onTouchEnd({ type: 'touchcancel' })
    this.stopPour()
    // 不弹全屏过渡卡片：直接换阶段，镜头平滑移过去。
    // 画布高度变化本轮不做处理（用户要求保持现状），因此面板高度变化仍会直接改变画布高度。
    const change = this.phaseTransition = { patch, committed: true }
    this.setData(patch, () => {
      if (this.phaseTransition !== change || this._disposed) return
      const settle = () => {
        if (this.phaseTransition !== change || this._disposed) return
        this.frameWork(true, PHASE_CAMERA_MS)
        if (patch.phase === 'nozzlePlace') this.initAssembly().catch(() => {})
        this.transitionTimer = setTimeout(() => this.finishPhaseTransition(), PHASE_CAMERA_MS)
      }
      this.resizeCanvas(true).then(settle).catch(error => {
        console.warn('换步后测量画布失败', error)
        settle()
      })
    })
  },

  // 过渡播完后再执行。有的步骤要等新阶段真正生效才能继续，
  // 比如本层没有夹心要求时抹平后要立刻盖下一层——过渡期间阶段还没换，直接调会被守卫拦掉。
  afterTransition(fn) {
    if (!this.phaseTransition) return fn()
    this._afterTransition = fn
  },

  finishPhaseTransition(commit = true) {
    clearTimeout(this.transitionTimer)
    const change = this.phaseTransition
    this.phaseTransition = null
    if (this._disposed) return
    const after = this._afterTransition
    this._afterTransition = null
    if (!(commit && change && !change.committed) && !after) return
    this.setData({ ...(commit && change && !change.committed ? change.patch : {}) }, () => {
      if (commit && after && !this._disposed) after()
    })
  },

  onOpenOrder() {
    if (this.data.orderDetailsOpen) return
    this.onTouchEnd({ type: 'touchcancel' })
    this.setData({ orderDetailsOpen: true, orderBackdrop: '', paperVisible: false, paperZoom: false, paperTransform: 'none' }, () => {
      const query = this.layoutQuery().in(this)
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

  onLoad(options={}) {
    this.quick=options.practice==='1'
    this.data.quick=this.quick
    this._disposed = false
    // 读取上次未完成的进度，切后台/回微信都不应从头开始
    this.checkpoint = null
    let restoredOrder = null
    try {
      const cp = this.quick?require('../../runtime/souvenir.js').read(wx,'practice',null):checkpoints.active(getApp().globalData.save)
      if (isValidCheckpoint(cp)) {
        this.checkpoint = cp
        if (isValidOrder(cp.order)) restoredOrder = cp.order
      }
    } catch (e) {}
    // 有原订单就恢复原订单，没有才新抽；退出/重进不再随机换要求
    if(this.quick&&!this.checkpoint){
      const chapter=options.chapter===undefined?0:Number(options.chapter)
      const prepared=require('../../core/letters.js').prepare(options.story,chapter)
      restoredOrder=prepared.order
      this.checkpoint={phase:'pipe',...prepared,recipe:RECIPE.map(r=>({...r,poured:r.target,confirmed:true})),coatCoverage:100}
    }
    const pick=!wx.progress&&/^[01]$/.test(options.choice)?orders.menu(getApp().globalData.save)[Number(options.choice)]:null
    this.setData({ order: orders.normalizeOrder(restoredOrder || pick || this.createOrder()) })
    try {
      const sys = wx.getSystemInfoSync()
      this.setData({ isDevtools: sys.platform === 'devtools' })
    } catch (e) {}
    this.buildOptions()
  },

  async onReady() {
    this._last = null
    try {
      if (this.preparation) await this.preparation
      else await this.initGL()
      if (this._disposed || this.data.error) return
      this.preparation=null
      if (this.checkpoint) {
        await this.restoreCheckpoint()
        // 跨设备只查看后返回时，不用重建后的阶段起点覆盖更细的原断点。
        this.lastCheckpointText = JSON.stringify(this.captureCheckpoint())
      }
      if (this._disposed) return
      if (this.data.phase === 'weigh') this.advancePhase({ phase: 'weigh' }, '蛋糕胚 · 圆形戚风')
      this.refreshDecor()
      await this.resizeCanvas(true)
      if (this.checkpoint && !this._disposed) this.frameWork(false)
      if (this._disposed) return
      this.display.metrics.mark('scene')
      this.setData({ ready:true })
      // 场景和订单都齐了，直接提交可操作首帧，不等下一次定时回调。
      if(!this._hidden)this.renderFrame()
      require('../../runtime/souvenir.js').mark(wx,this.quick?'quickStart':'fullStart')
      if(!this.checkpoint&&!wx.progress)this.saveCheckpoint()
      this.startRenderLoop()
    } catch (e) {
      if (!this._disposed) this.setData({error:e.message || String(e)})
    }
  },

  getCanvas(id) {
    return new Promise((resolve, reject) => {
      this.layoutQuery()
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
      this.layoutQuery()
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

  // 单次初始化分段让出事件循环，让已点击的按钮与返回手势能及时响应。
  async loadingStep(label){
    // 只在一帧做了足够多的工作时让出主线程，减少反复上传全屏加载层。
    const now=Date.now()
    if(!this.preloading&&!this._disposed&&now-(this._loadingLabelAt||0)>95){
      this._loadingLabelAt=now
      this.setData({loadingStep:label})
    }
    if(now-(this._loadYieldAt||0)>32)await new Promise(resolve=>setTimeout(resolve,0))
    this._loadYieldAt=Date.now()
    return !this._disposed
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
      if(!this.preloading)this.display.metrics.mark('model')
      if(!await this.loadingStep('准备烘焙台'))return
      const ctx = buildKitchen(THREE,true)
      this.scene=ctx.scene
      if(!await this.loadingStep('摆放工具'))return
      assets.install(ctx)
      this.contactShadows=ctx.contactShadows
      // 统一木纹：架子与抽屉内芯换成 GPT 生成的贴图
      this.walls=ctx.walls
      const floorReady = applyFloorTexture(this, THREE)
      const wallReady = applyWallTexture(this, '/pages/kitchen/images/bakery-walls-v3.jpg')
      this.fruitAtlasReady = loadFruitAtlas(this)
      const materialsReady = unifyMaterials(this, ctx.scene)
      addCounterFrontRoundover(THREE, ctx.scene)
      this.decorGroup = new THREE.Group()
      this.scene.add(this.decorGroup)
      this._decorLoading=true
      const decorReady=loadDecorTextures(this, THREE).catch(e=>{
        if(this._disposed)return
        this._decorLoading=false
        console.warn('展示柜贴图加载失败',e.message)
        this.refreshDecor()
      })
      const plantReady=addPlant(this).then(plant=>{
        if(plant&&!this._disposed)this.plantDecor=plant
        else if(plant)plant.dispose()
      })
      this.unifiedCount=await materialsReady
      if(this._disposed||!await this.loadingStep('准备食材'))return
      this.labelCount = await attachShelfLabels(this, ctx.ingredients, THREE)
      // 环境反射：让玻璃、陶瓷、金属获得高光与反射
      if (this._disposed) return
      if(!this.preloading)this.display.metrics.mark('material')
      if(!await this.loadingStep('准备灯光和材质'))return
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
      this.panBottom = ctx.panBottom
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
      this.camera.aspect = this.width / this.height
      this.camera.updateProjectionMatrix()

      this.camera.rotation.order = 'YXZ'
      this.camera.lookAt(ctx.target)
      this.baseYaw = this.yaw = this.camera.rotation.y
      this.basePitch = this.pitch = this.camera.rotation.x
      this.camera.updateMatrixWorld()
      this.canvasRect = rect
      // 在进入操作前完成静态场景，避免拖动时替换整面墙、重建展示柜。
      await Promise.all([floorReady,wallReady,decorReady,plantReady])
      if(this._disposed)return
      // 桌面窗光斑：独立叠加层，保证固定视角下可见
      this.sunPatch = addSunPatch(this.scene, COUNTER_TOP + 0.006, COUNTER_Z)
      this.wallGlow = addWallGlow(this.scene, 4.4, 2.65, -1.497)
      this.bowlA.contents.yolks.children.forEach((y) => { y.visible = false })

      // 记录每种原料在置物架上的"家"，倒完要放回去
      this.ingredientHomes = {}
      this.eggHomes = this.ingredients.eggMeshes.map(egg => ({
        position:egg.position.clone(),rotation:egg.rotation.clone(),scale:egg.scale.clone()
      }))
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
      // 首屏之外的柜子和窗口也提前准备，转动视角时无需再传整张贴图。
      if(!await this.loadingStep('布置厨房'))return
      await this.display.prepareRoom(this.scene,this.camera,this)
    } catch (err) {
      if (!this._disposed) this.setData({ error: (err && err.message) ? err.message : String(err) })
    }
  },

  createRenderer() {
    this.webglRenderer = this.display.renderer
    configureRenderer(this.webglRenderer)


  },

  renderFrame() {
    if (!this.webglRenderer) return
    // 只在影响布局的字段变化时生成快照，避免逐帧拼接字符串。
    const d = this.data, prev = this.canvasLayout
    if (!prev || prev.phase !== d.phase || prev.ready !== d.ready || prev.admireMode !== d.admireMode ||
        prev.decorPanelOpen !== d.decorPanelOpen || prev.materialNote !== d.materialNote ||
        prev.cream !== !!d.appliedCream || prev.fruit !== !!d.fruitCount || prev.deco !== !!d.decoCount ||
        prev.wishMode !== d.wishMode || prev.currentConfirmed !== d.currentConfirmed ||
        prev.starterBonus !== d.starterBonus || prev.leveledUp !== d.leveledUp) {
      this.canvasLayout = {
        phase: d.phase, ready: d.ready, admireMode: d.admireMode, decorPanelOpen: d.decorPanelOpen,
        materialNote: d.materialNote, cream: !!d.appliedCream, fruit: !!d.fruitCount, deco: !!d.decoCount,
        wishMode: d.wishMode, currentConfirmed: d.currentConfirmed, starterBonus: d.starterBonus, leveledUp: d.leveledUp
      }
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
      this.display.release(this)
      this.createRenderer()
      this.contextLost = false
      this.setData({ renderPaused: false })
    }

    this.advanceCamera(Date.now())
    this.advanceStirMotion(Date.now())
    this.advanceOvenGlow(Date.now())
    this.advanceEggFlights(Date.now())
    if (this.eggCrack) this.advanceEggCrack(Date.now())
    this.advancePourIntoPan(Date.now())
    this.advancePourMeringue(Date.now())
    this.advanceOvenAnim(Date.now())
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
    if (this.flourMotion) this.moveFlour(Date.now())
    // Switching ingredients must keep the previous container's return motion alive.
    if(this.ingredientHomes) for(const key in this.ingredients.items) {
      const item = this.ingredients.items[key]
      if(item===this.pourTarget || (key==='flour' && this.flourMotion))continue
      const home=this.ingredientHomes[key]
      if (item.position.equals(home) && item.rotation.z === 0 && (!item.userData.cap || item.userData.cap.visible)) continue
      item.position.lerp(home,.2);item.rotation.z*=.8
      if(item.position.distanceTo(home)<.001){item.position.copy(home);item.rotation.z=0}
      if(item.userData.cap)item.userData.cap.visible=true
    }
    if (this.pourTarget && this.pourKey!=='flour') {
      const pouring = !!this._pourClock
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
    this.advanceIngredients(Date.now())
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
    // R11：按住连挤。手指按住顶面不动时，按 PIPE_HOLD_MS 间隔自动挤出下一朵：
    // 正下方被上一朵占住就由 findNearbySpot 在手指周围找最近空位；周围都满了才停。
    if (this.pipeHold && this.data.phase === 'pipe') {
      const now = Date.now()
      if (now >= this.pipeHold.next) {
        this.pipeHold.next = now + PIPE_HOLD_MS
        const g = this.gesture
        const at = g && g.kind === 'pipeHold' && g.last ? g.last : this.pipeHold
        if (this.finishingTouch({ x: at.x, y: at.y }, true) === 'full') {
          this.pipeHold = null
          wx.showToast({ title: '这一圈挤满了，挪个位置继续', icon: 'none' })
        }
      }
    }
    if (this.pipeMotion) this.advanceRosette(Date.now())
    else if (this.pipeQueue && this.pipeQueue.length) this.startRosette(Date.now())

    const meter = this._coverage
    if (meter && meter.cells === this.covered && meter.phase === this.data.phase &&
        meter.pending && Date.now() - this._lastSpreadUi >= 500) {
      meter.pending = false
      this._lastSpreadUi = Date.now()
      this.setData({ spreadProgress: meter.progress })
    }
    if (this._pourClock) this.advancePour(Date.now())
    if (this.data.decorPanelOpen) this.syncFacingWall()
    this.contactShadows?.update(this.camera)
    this.display.present(this)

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
        // 搅动时统计照常，读数并入下一次进度刷新，避免另开 UI 消息。
        const busy = this.data.decorPanelOpen || this._pourClock || this.bakeTimer || this.data.pipeBusy ||
          now - (this._lastSpreadUi || 0) < 1000 || now - (this._pourEnded || 0) < 1000 ||
          now - (this._lastStirAt || 0) < 1000
        if (!busy) this.setData({ fps, triangles })
      }
    }
  },

  // 大袋先离架再俯转，袋口按三轴实际缩放定位，回程沿原路线。
  moveFlour(now) {
    const m=this.flourMotion, bag=this.ingredients.items.flour, b=this.bowlA.group.position
    const active=this.pourKey==='flour' && !!this._pourClock
    m.t=clamp(m.t+(active?1:-1)*Math.min(50,now-m.last)/520,0,1)
    m.last=now
    const ease=x=>{x=clamp(x,0,1);return x*x*(3-2*x)}
    const pull=ease(m.t/.36), turn=ease((m.t-.36)/.64)
    const home=this.ingredientHomes.flour
    bag.rotation.z=-2.04*turn
    const lip=m.lip.copy(MOUTH_LOCAL.flour).multiply(bag.scale).applyQuaternion(bag.quaternion)
    bag.position.set(home.x,home.y+.014*pull,home.z+.58*pull)
    bag.position.lerp(m.dst.set(b.x,b.y+.296,b.z).sub(lip),turn)
    if(this.pourKey==='flour'){
      this.pourPoints.visible=!!active && m.t>=1
      if(this.pourPoints.visible)this.updateParticles()
    }
    if(!active && !m.t){
      this.flourMotion=null
      if(this.pourKey==='flour')this.pourTarget=null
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
    const spread = isPowder ? .021 : .008
    const pos = this.pourPoints.geometry.attributes.position

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      p.t += dt * p.speed
      if (p.t > 1) p.t = 0
      const t = isPowder ? ((i<65 ? i/65 : (i-65)/25) + now*.00175)%1 : p.t
      // 面粉扩散、抖动明显；液滴收拢成细流
      const core=isPowder && i<65
      const wobble = isPowder ? Math.sin(t*18+i)*.004*t : 0
      pos.setXYZ(
        i,
        mouth.x + (bowl.x - mouth.x) * t + (core ? .001*Math.sin(t*12) : p.ox*spread*t+wobble),
        mouth.y + (bowl.y - mouth.y) * t * t,
        mouth.z + (bowl.z - mouth.z) * t + (core ? 0 : p.oz*spread*t)
      )
    }
    pos.needsUpdate = true
  },

  // ---------- 手动称料 ----------
  currentItem() {
    return this.data.recipe.find((r) => r.key === this.data.currentKey)
  },

  syncWeighPanel(item, extra) {
    this.setData(Object.assign(weighPanelData(item), extra || {}))
  },

  onSelectIngredient(e) {
    if (this.data.phase !== 'weigh') return
    this.stopPour()
    const key = e.currentTarget.dataset.key
    const item=this.data.recipe.find(r => r.key === key)
    this.syncWeighPanel(item, { currentKey:key, tip:item.confirmed?'这份已确认，可选择其他原料':
      key==='eggs'?'点「加一枚鸡蛋」，取齐 4 枚后确认':'按住倒入'+item.name+'，达到目标重量后松手' })
  },

  // 每帧用实际流动时间计算重量。读数、碗内用量和结算取自同一值。
  advancePour(now) {
    const clock = this._pourClock
    if (!clock) return
    const { item } = clock
    const elapsed = Math.max(0, now - clock.last)
    clock.last = now
    if (item.key === 'flour' && this.flourMotion?.t !== 1) return
    if (!clock.flowing) {
      clock.flowing = true
      return
    }
    if (!elapsed || item.poured >= item.target * 2) return
    item.poured = Math.min(item.target * 2, item.poured + item.rate * elapsed / 1000)
    this.updatePourVisual(item)
    const previous = this._scale
    const feedback = pourFeedback(item)
    if(feedback.cls==='ok'&&previous.feedback.cls!=='ok'&&this.bellFor!==item.key){this.bellFor=item.key;wx.feedback('bell')}
    const changed = Math.round(previous.value) !== Math.round(item.poured) || feedback.cls !== previous.feedback.cls || feedback.text !== previous.feedback.text
    previous.value = item.poured
    previous.feedback = feedback
    if (changed) this.display.meterChanged()
  },

  onPourStart() {
    const item = this.currentItem()
    if (this.data.phase !== 'weigh' || !item || item.confirmed || item.unit === '枚') return
    if (this._pourClock) return

    if(item.key==='flour' && !this.flourMotion)this.flourMotion={t:0,last:Date.now(),lip:new THREE.Vector3(),dst:new THREE.Vector3()}
    this.pourKey = item.key
    this.pourTarget = this.ingredients.items[item.key]
    this.pourPoints.material.color.set(STREAM_COLORS[item.key] || 0xffffff)
    this.pourPoints.material.size = item.key === 'flour' ? .010 : .005
    this._pourClock = { last: Date.now(), item, flowing: item.key !== 'flour' || this.flourMotion?.t === 1 }
    this._scale = { value: item.poured, feedback: pourFeedback(item) }
    this.setData({ pouring: true, liveScale: true })
  },

  onPourEnd() {
    this.stopPour()
  },

  stopPour() {
    if (!this._pourClock && !this.data.pouring) return
    const item = this.currentItem()
    this._scale = null
    this._pourClock = null
    this._pourEnded = Date.now()
    this.syncWeighPanel(item, { pouring: false, liveScale: false })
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
    if (key === 'flour') {
      const bag = this.ingredients.items.flour
      const body = bag.getObjectByName('paper_bag')
      const label = bag.getObjectByName('package-label-flour')
      if (body?.morphTargetInfluences) {
        const empty = clamp(ratio, 0, 1)
        body.morphTargetInfluences[0] = empty
        if (label) {
          label.position.z = .0267 - .0056 * empty
          label.scale.x = 1 - .075 * empty
        }
      }
    }
    c.mesh.scale.y = level
    c.mesh.position.y = c.bottom + (c.height * level) / 2
  },

  workView() {
    // 任务二：入模动画期间强制回默认机位（碗和模具都在画面里）。
    if (this._defaultView) return null
    // 第九轮：进出炉期间镜头跟着蛋糕中心；烘烤时停在门口原尺寸蛋糕的位置。
    if (this._ovenFocus && this.oven && this.oven.group) {
      if (this._ovenFollow) return this.ovenFollowView()
      const target = this.oven.group.localToWorld(new THREE.Vector3(0, .125, .185))
      const position = this.oven.group.localToWorld(new THREE.Vector3(0, .125, .635))
      position.y += .12
      return { target, position }
    }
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
    if (phase === 'separate') {
      // 分蛋时同时看见两只碗，搅拌时再回到单碗特写。
      const target = this.bowlA.group.position.clone().lerp(this.bowlB.group.position, .5)
      target.y += .07
      return { target, span: .65, phi: .77, pitchLimits: [.37, 1.06], yawLimit: .85, minRadius: .55 }
    }
    if (BOWL_PHASE.test(phase)) {
      const bowl = this.currentBowl().group
      const target = bowl.getWorldPosition(new THREE.Vector3())
      target.y += .051
      return { target, span: .48, phi: .85, pitchLimits: [.37, 1.06], yawLimit: .85, minRadius: .55 }
    }
    if (phase === 'weigh') {
      // 同时保留接料碗、秤和倒料落点。
      // 这一步所有原料都倒进秤上的碗，默认朝向里碗在画面左边缘，看不清倒料和秤。
      const target = this.bowlA.group.getWorldPosition(new THREE.Vector3())
      target.y += .051
      return {target,span:.59,phi:.86,minRadius:.65,pitchLimits:[.38,1.14],yawLimit:.8}
    }
    if (phase === 'nozzlePlace' || phase === 'nozzleScrew') {
      // 装花嘴：机位不动，只把镜头转向裱花袋和花嘴那一侧，不放大。
      // 花嘴从右侧台面飞进袋口，默认朝向里它们在画面右边缘，看不清对位。
      const bag = this.bag.getWorldPosition(new THREE.Vector3())
      const nozzle = this.nozzle.getWorldPosition(new THREE.Vector3())
      const target = bag.add(nozzle).multiplyScalar(.5)
      target.y += .03
      return { target, lookOnly: true }
    }
    return null
  },

  frameWork(animate, duration = PHASE_CAMERA_MS) {
    if (!this.camera) return
    if (this.data.decorPanelOpen && this.data.decorMiddleView) {
      this.workOrbit = this.cameraMove = null
      this.viewHome = new THREE.Vector3(0, 1.45, .8)
      this.camera.position.copy(this.viewHome)
      this.cameraPhase = this.data.phase
      this.camera.updateMatrixWorld()
      return
    }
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
    } else if (view && view.position) {
      // 指定世界机位：仍交给 cameraMove 平滑插值，不另建动画系统。
      position.copy(view.position)
      this.viewHome = position.clone()
      rotation.setFromRotationMatrix(new THREE.Matrix4().lookAt(position, view.target, this.camera.up))
    } else if (view && view.lookOnly) {
      // 只转镜头、不动机位（不放大），朝向目标点
      rotation.setFromRotationMatrix(new THREE.Matrix4().lookAt(position, view.target, this.camera.up))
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
    if (this.gesture?.edgeSpeed) this.advanceDecorDrag(now)
  },

  dragCamera(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return
    // 补2：蛋白霜倒入动画期间锁定拖屏转镜头（foldReady 不属于搅拌阶段，否则会一转就乱）
    // 第八轮：烤箱关注期间同样锁拖屏，避免烘烤中跳回默认机位。
    if (this._meringueAnim || this._ovenFocus) return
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
    this.bellFor=null
    const item = this.currentItem()
    if (!item || this.data.phase !== 'weigh') return
    this.stopPour()
    item.poured = 0
    item.confirmed = false
    if (item.key === 'eggs') this.returnEggsToTray()
    this.updateContainerLevel(item.key, 0)
    const mesh = this.bowlA.contents[item.key]
    if (mesh) mesh.visible = false
    this.syncWeighPanel(item)
    wx.showToast({ title: item.key === 'eggs' ? '鸡蛋已放回蛋托' : '已倒掉，重新称这份', icon: 'none' })
  },

  returnEggsToTray() {
    this.eggFlights = []
    const tray = this.ingredients.items.eggs
    this.ingredients.eggMeshes.forEach((egg, i) => {
      egg.visible = true
      if (egg.parent !== tray) tray.add(egg)
      const home=this.eggHomes[i]
      egg.position.copy(home.position)
      egg.rotation.copy(home.rotation)
      egg.scale.copy(home.scale)
    })
  },

  // R3：备料阶段把鸡蛋从货架蛋托拿到碗边（可见动作），磕蛋仍在分蛋阶段。
  // 鸡蛋落到碗 A 旁边并排摆放；这一步不改 eggsLeft，磕蛋才递减。
  onAddEgg() {
    const item = this.currentItem()
    if (this.data.phase !== 'weigh' || !item || item.unit !== '枚' || item.confirmed) return
    if (item.poured >= item.target) return
    item.poured++
    this.syncWeighPanel(item)
    this.flyEggToBowl(item.poured - 1)
  },

  // R3：单枚鸡蛋从蛋托飞到碗边的动画。飞行中鸡蛋脱离蛋托父节点，
  // 落到台面后挂在碗 A 的父节点下，方便磕蛋阶段逐枚取用。
  flyEggToBowl(index) {
    const eggs = this.ingredients && this.ingredients.eggMeshes
    if (!eggs || !eggs[index]) return
    if (this.eggFlights) for (const f of this.eggFlights) if (f.index === index) return
    const egg = eggs[index]
    const tray = this.ingredients.items.eggs
    const scene = this.scene
    // 起点：蛋托里的世界坐标；终点：碗 A 右前方空台面上，按序号并排。
    // 落点经过实测筛选：碗左前方（x-0.12）投影到屏幕 x≈37，贴着画面左边缘出画；
    // 碗右前方紧邻处（x+0.13）投影到 x≈163，但那里是电子秤支架，鸡蛋被支架挡住大半；
    // 最终取 x+0.40 / z+0.52，投影到屏幕 x≈252–376、y≈711，落在电子秤支架右下方的空台面，
    // 4 枚并排都在画面内，且不被碗 B 与秤支架遮挡。
    // 高度不能沿用碗的 y：碗 A 在秤上（y≈0.932），而台面在 COUNTER_TOP=0.9，
    // 鸡蛋半径约 0.021×1.855≈0.039，直接用碗的 y 会让鸡蛋有一半埋在台面下看不见。
    // 所以落点 y 取「台面 + 鸡蛋自身半径」，让鸡蛋立在台面上。
    egg.updateMatrixWorld(true)
    const from = egg.getWorldPosition(new THREE.Vector3())
    const bowlPos = this.bowlA.group.position
    egg.geometry.computeBoundingSphere()
    // 蛋托组被 fitShelfItems 非等比缩放（x/z 可达 3~7 倍），scene.attach 会把畸形缩放原样带出来，
    // 台面上就成了巨蛋；出托即归一回设计比例（1, 1.3, 1），半径按归一后实算。
    const eggRadius = (egg.geometry.boundingSphere ? egg.geometry.boundingSphere.radius : .021) * 1.3
    const to = new THREE.Vector3(
      bowlPos.x + .40 + index * .06,
      COUNTER_TOP + eggRadius,
      bowlPos.z + .52)
    scene.attach(egg)
    egg.scale.set(1, 1.3, 1)
    this.eggFlights = this.eggFlights || []
    this.eggFlights.push({ index, egg, tray, from, to, start: Date.now(), duration: 620 })
  },

  // R3：推进鸡蛋飞行。每帧调用；落定后把鸡蛋挂到场景下并保持可见。
  advanceEggFlights(now) {
    const list = this.eggFlights
    if (!list || !list.length) return
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i]
      const t = Math.min(1, (now - f.start) / f.duration)
      const ease = t * t * (3 - 2 * t)
      // 抛物线：水平匀速插值，垂直加一个上抛弧度
      f.egg.position.lerpVectors(f.from, f.to, ease)
      f.egg.position.y += Math.sin(t * Math.PI) * .16
      if (t >= 1) {
        f.egg.position.copy(f.to)
        f.egg.rotation.set(0, 0, 0)
        list.splice(i, 1)
      }
    }
  },

  // R3：磕蛋时把碗边的鸡蛋用掉（隐藏），并让秤读数变化。
  consumeBowlEgg(index) {
    const eggs = this.ingredients && this.ingredients.eggMeshes
    if (!eggs || !eggs[index]) return
    eggs[index].visible = false
    const item = this.data.recipe.find((r) => r.key === 'eggs')
    if (item && this.data.phase === 'weigh') this.syncWeighPanel(item)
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
      Object.assign(patch, weighPanelData(next))
      patch.tip = item.name + ' 已确认。接着称 ' + next.name
    } else {
      // 最后一份可以是任意原料，分蛋只显示未磕鸡蛋的重量。
      const egg = recipe.find(row => row.key === 'eggs')
      Object.assign(patch, weighPanelData(egg), { currentKey:'eggs', eggsLeft:egg.target })
      patch.phase = 'separate'
      patch.subStep = 2
      patch.stages = buildStages('separate')
      patch.tip = '材料已称好，逐枚磕蛋分离蛋清和蛋黄'
    }
    this.advancePhase(patch)
  },

  // ---------- 分蛋 ----------
  onSeparateTap() {
    if (this.data.phase !== 'separate' || this.eggCrack || this.phaseTransition) return
    const index = 4 - this.data.eggsLeft
    if (index >= 4) return
    wx.feedback('egg')
    const egg = this.ingredients.eggMeshes[index]
    if (this.eggFlights) this.eggFlights = this.eggFlights.filter(f => f.egg !== egg)
    if (egg.parent !== this.scene) this.scene.attach(egg)
    egg.scale.set(1, 1.3, 1)
    if (!this.eggParts) {
      // 四次共用两片蛋壳和一条蛋清，随场景一起释放。
      const shell = egg.material.clone()
      shell.side = THREE.DoubleSide
      const half = new THREE.Mesh(new THREE.SphereGeometry(.021, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), shell)
      const stream = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), this.bowlB.contents.whites.material)
      this.eggParts = [half, half.clone(), stream]
      for (const part of this.eggParts) { part.visible = false; this.scene.add(part) }
    }
    const from = egg.position.clone()
    const rim = this.bowlB.group.position.clone().add(new THREE.Vector3(-.10, .097, 0))
    const above = this.bowlB.group.position.clone().add(new THREE.Vector3(0, .165, 0))
    const home = this.bowlA.contents.yolks.children[index].position.clone()
    const dest = this.bowlA.group.position.clone().add(home)
    dest.y = this.bowlA.group.position.y + .043
    this.eggCrack = { index, egg, from, rim, above, home, dest, start: Date.now() }
  },

  advanceEggCrack(now) {
    const { index, egg, from, rim, above, dest, start } = this.eggCrack
    const ms = now - start
    const step = (a,b) => clamp((ms-a)/(b-a), 0, 1)
    const lift = step(0, 250), open = step(340, 500), pour = step(430, 710)
    const transfer = step(660, 900)
    const [left, right, stream] = this.eggParts
    egg.position.lerpVectors(from, rim, lift)
    egg.position.y += Math.sin(Math.PI * lift) * .12
    egg.rotation.z = Math.PI / 2 * lift
    if (ms >= 250) egg.position.lerpVectors(rim, above, step(250, 360))
    egg.visible = ms < 340
    const yolks = this.bowlA.contents.yolks, yolk = yolks.children[index]
    const white = this.bowlB.contents.whites
    for (const sign of [-1, 1]) {
      const part = sign < 0 ? left : right
      part.visible = ms >= 340 && ms < 850
      part.position.copy(above)
      part.position.x += sign * .023 * open
      part.position.lerp(dest, transfer)
      part.position.y += transfer * .095
      part.rotation.z = -sign * (Math.PI / 2 - open * .48)
      part.scale.setScalar(1 - step(760, 850))
      part.scale.y *= 1.3
    }
    stream.visible = pour > 0 && pour < 1
    if (pour > 0) {
      white.visible = true
      updateBowlFill(white, .009 + .0045 * (index + pour))
      const surface = this.bowlB.group.position.y + white.userData.fill.level
      const top = surface + (above.y - surface) * (1 - step(615, 710))
      const bottom = top - (top - surface) * step(430, 520)
      stream.position.set(above.x, (top + bottom) / 2, above.z)
      stream.scale.set(.006, (top-bottom) / 2, .006)
    }
    if (ms >= 360) {
      yolks.visible = yolk.visible = true
      yolk.position.lerpVectors(above, dest, transfer).sub(this.bowlA.group.position)
      yolk.position.y += Math.sin(transfer * Math.PI) * .068
      yolk.scale.y = .85 - .3 * transfer
    }
    if (ms < 900) return
    this.eggCrack = null

    const eggsLeft = this.data.eggsLeft - 1
    const done = eggsLeft === 0
    // R3：磕蛋时秤读数变化——已磕枚数 × 50g，与磕蛋动作同步。
    const eggItem = this.data.recipe.find((r) => r.key === 'eggs')
    if (eggItem) {
      // 秤上剩余枚数单独显示，配方始终保留确认的用量。
      this.syncWeighPanel({ ...eggItem, poured: eggsLeft })
    }
    this.stirAngle = 0
    this.advancePhase({
      eggsLeft,
      phase: done ? 'yolkMix' : 'separate',
      subStep: done ? 3 : 2,
      stirProgress: 0,
      tip: done
        ? '分蛋完成，在碗里画圈搅拌油和牛奶'
        : '这枚分好了，再磕一枚。'
    })
    // N7 分糖：称好的细砂糖按工艺分成两份，蛋黄糊一份、蛋白霜一份
    if (done) {
      this.splitSugar()
      // R4：进入拌蛋黄糊时把过渡重置到起点（纯油奶、不透明），避免沿用上一轮残留。
      this.blendYolkBatter(0)
    }
  },

  // N7 分糖：称料时糖落在蛋黄碗；分蛋完成后把蛋白用的一份挪到蛋白碗。
  // 只是表现层，不改存档结构。
  splitSugar() {
    const from = this.bowlA.contents.sugar
    const to = this.bowlB.contents.sugar
    if (!from || !to) return
    from.scale.set(.62, .3, .62)   // 蛋黄糊留约三分之一
    from.position.set(.012, .026, .012)
    to.visible = true
    to.scale.set(1, to.userData.fullScale, 1)
    this._sugarUsed = 0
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

  getStirCenter(bowl) {
    // 碗组原点在碗底，投影比可见液面偏低；画圈应围绕液面而非碗底。
    const key = this.data.phase === 'whip' ? 'foam' : this.data.phase === 'fold' ? 'finalBatter' : 'yolkBatter'
    const level = bowl.contents[key].userData.fill?.level || .045
    const v = bowl.group.localToWorld(new THREE.Vector3(0, level, 0)).project(this.camera)
    return { x: (v.x * .5 + .5) * this.width, y: (-v.y * .5 + .5) * this.height }
  },

  addStirProgress(delta, radius, dt) {
    // 任务二：入模动画期间阶段仍是 fold，必须屏蔽搅拌，否则会再次触发「翻拌完成」。
    if (this._pouring) return
    // 容许在液面上轻轻画小圈，仍过滤中心抖动与角度跳变。
    if (radius < 12 || delta > 1.2 || delta <= 0) return

    if (this.data.phase === 'fold') {
      const speed = (delta / Math.max(dt, 1)) * 1000
      if (speed > DEFOAM_SPEED) {
        this.defoamValue = Math.min(40, (this.defoamValue || 0) + (speed - DEFOAM_SPEED) * 0.05)
        updateBowlFill(this.bowlA.contents.finalBatter, .063 - this.defoamValue * .00025)
      }
    }

    this._stirMotionAngle = (this._stirMotionAngle || 0) + delta
    this._lastStirAt = Date.now()
    this.stirAngle = (this.stirAngle || 0) + delta
    const p = Math.min(100, Math.round((this.stirAngle / STIR_TARGET) * 100))
    const now = Date.now()
    // 3D 液面独立跟随原始进度，避免界面限频后液位也每半秒跳一次。
    if (p !== this._lastStirVisualProgress || this._stirVisualPhase !== this.data.phase) {
      this._lastStirVisualProgress = p
      this._stirVisualPhase = this.data.phase
      this.updateStirVisual(p)
    }
    if (p !== this.data.stirProgress && (p >= 100 || now - (this._lastStirUi || 0) >= 500)) {
      this._lastStirUi = now
      const patch = { stirProgress: p }
      if (this.data.phase === 'fold') patch.defoam = Math.round(this.defoamValue || 0)
      if (this.data.phase === 'whip') patch.whipStage = whipStageText(p)
      if (this._pendingSugarNote) {
        patch.sugarNote = this._pendingSugarNote
        this._pendingSugarNote = null
      }
      if (this.data.isDevtools && this._lastFps !== undefined) {
        patch.fps = this._lastFps
        patch.triangles = this._lastTri
      }
      this.setData(patch)
    }
    if (p >= 100) this.completeStir()
  },

  updateStirVisual(p) {
    // R4：油奶乳化改为连续过渡。原先在 EMULSIFY_UNTIL 处硬切换显隐，
    // 观感是「一下就变」。现在油奶层与蛋黄糊按进度交叉淡入，颜色、液面同步插值。
    if (this.data.phase === 'yolkMix') {
      this.blendYolkBatter(p)
    }
    if (this.data.phase === 'whip') {
      const foam = this.bowlB.contents.foam
      this.bowlB.contents.whites.visible = false
      foam.visible = true
      const strength = p >= 100 ? 0 : Math.max(0, 1 - (Date.now() - (this._lastStirAt || 0)) / 300)
      updateBowlFill(foam, .029 + p / 100 * .037, this._stirMotionAngle || 0, strength)
      this.bowlB.contents.peaks.position.y = foam.userData.fill.level
      const stiffness = Math.max(0, Math.min(1, (p - 54) / 46))
      this.bowlB.contents.peaks.visible = stiffness > 0
      this.bowlB.contents.peaks.scale.y = stiffness
      this.updateSugarPile(p)
    }
  },

  // R4：油奶 → 蛋黄糊的连续过渡。t 从 0（纯油奶）到 1（纯蛋黄糊），
  // 过渡区间跨 EMULSIFY_UNTIL 前后，避免 0% 就有蛋黄糊、也避免 100% 才突然成形。
  blendYolkBatter(p) {
    const contents = this.bowlA.contents
    const SPAN = 26
    const t = Math.max(0, Math.min(1, (p - (EMULSIFY_UNTIL - SPAN / 2)) / SPAN))
    const ease = t * t * (3 - 2 * t)
    // 油奶层随进度淡出：先降不透明度，再整体隐藏
    for (const key of ['milk', 'oil']) {
      const mesh = contents[key]
      if (!mesh) continue
      mesh.visible = ease < 1
      if (mesh.material) {
        mesh.material.transparent = ease > 0
        mesh.material.opacity = 1 - ease
      }
    }
    // 保留刚落碗的四枚蛋黄，动手搅拌后渐渐融进蛋糊。
    for (const key of ['flour', 'sugar']) if (contents[key]) contents[key].visible = false
    if (contents.yolks) {
      contents.yolks.visible = p < 20
      contents.yolks.scale.y = Math.max(.6, 1 - p * .02)
    }
    const batter = contents.yolkBatter
    if (batter) {
      batter.visible = ease > 0
      if (batter.material) {
        batter.material.transparent = ease < 1
        batter.material.opacity = ease
      }
      // 液面随进度缓慢上升，由玩家搅动驱动
      if (batter.userData.fill) updateBowlFill(batter, .032 + ease * .016)
    }
  },

  // N7 油奶乳化阶段：只留玉米油与牛奶，面粉与蛋黄先不出现
  showEmulsion() {
    const contents = this.bowlA.contents
    for (const key of ['flour', 'sugar', 'yolks', 'yolkBatter']) if (contents[key]) contents[key].visible = false
    contents.milk.visible = true
    contents.oil.visible = true
  },

  // N7 蛋白分三次加糖：每过一个节点，蛋白碗里的糖堆少一截，并提示一次
  updateSugarPile(p) {
    const pile = this.bowlB.contents.sugar
    if (!pile) return
    const used = sugarAdditions(p)
    const remaining = (3 - used) / 3
    pile.visible = remaining > 0
    pile.scale.y = pile.userData.fullScale * Math.max(.12, remaining)
    if (used !== (this._sugarUsed || 0)) {
      this._sugarUsed = used
      if (used > 0) {
        const label = ['鱼眼大泡时加第一次糖', '泡沫细腻时加第二次糖', '湿性发泡时加最后一次糖'][used - 1]
        this._pendingSugarNote = label
      }
    }
  },

  advanceStirMotion(now) {
    if (!this.whisk) return
    // R5：刮刀已移除，所有搅动与翻拌阶段统一用打蛋器，不再按阶段切换子物体显隐。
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
    const center=bowl.group.position
    this.whisk.position.set(center.x+Math.cos(angle)*.035,center.y+level-immersion,center.z+Math.sin(angle)*.03)
    this.whisk.rotation.set(Math.sin(angle) * .15, angle * 1.5, Math.cos(angle) * .15)
    if (strength > 0) updateBowlFill(content, level, angle, strength)
  },

  showYolkBatter() {
    const contents = this.bowlA.contents
    for (const key of ['flour', 'milk', 'oil', 'sugar', 'yolks']) if (contents[key]) contents[key].visible = false
    contents.yolkBatter.visible = true
  },

  completeStir() {
    const phase = this.data.phase
    this.stirAngle = 0

    if (phase === 'yolkMix') {
      // R4：搅到 100% 时把过渡收尾，确保油奶层隐藏、蛋黄糊不透明度回到 1。
      this.blendYolkBatter(100)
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
      // 任务二：不再瞬间切换，播一段「碗端过去往下倒」的入模动画，播完才进烤胚。
      this.playPourIntoPan(Math.round(this.defoamValue || 0))
    }
  },

  onFoldTap() {
    if (this._pouring || this.data.phase !== 'foldReady') return
    // 第六轮补：原来是瞬间切换（缺倒入动作），改为播蛋白霜倒入动画，收尾在 finishMeringuePour。
    this.playPourMeringue()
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

  // ---------- 任务二：面糊入模（碗端过去往下倒） ----------
  // 镜头先回默认机位 → 碗端到模具上方倾斜 → 液柱 + 碗内液面下降 + 模具内液面上涨 → 回正放回。
  // 全程约 2.6 秒（端碗 0.8 / 倒 1.1 / 回正 0.7），不可跳过；中断直接跳到结束态。
  // 第七轮：蛋糕体高度系数统一入口。cake 组内同时挂着模具 pan 与面糊 sponge，
  // 整组压扁会把模具也压成平面；给模具反向缩放，把被压掉的高度撑回来（模具始终是完整圆筒）。
  setBatterScaleY(v) {
    this.cake.scale.y = v
    if (this.pan) {
      // 同时补偿模具中心的高度，让面糊从模底长高。
      this.pan.scale.y = 1 / Math.max(v, .001)
      this.pan.position.y = .0725 * this.pan.scale.y
    }
  },

  // 第十三轮：量取转盘顶面（排除蛋糕本体），再把金属模具底面贴到该高度。
  // 倒料时蛋糕组会随面糊长高，pan 的反向补偿会改变模具底面相对 cake 原点的偏移，
  // 所以对齐必须在每次 setBatterScaleY 之后重做，不能只靠固定终点高度。
  measureTurntableTopY() {
    if (!this.turntable) return null
    this.turntable.updateMatrixWorld(true)
    const underCake = (node) => {
      let cur = node
      while (cur) { if (cur === this.cake) return true; cur = cur.parent }
      return false
    }
    let top = -Infinity
    this.turntable.traverse((child) => {
      if (!child.geometry || underCake(child) || child.name === 'turntable-rim') return
      child.geometry.computeBoundingBox()
      const box = child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld)
      top = Math.max(top, box.max.y)
    })
    return Number.isFinite(top) ? top : null
  },

  alignPanToTurntable(topY) {
    if (!this.pan || !this.cake || !Number.isFinite(topY)) return
    this.cake.updateMatrixWorld(true)
    this.pan.geometry.computeBoundingBox()
    const box = this.pan.geometry.boundingBox.clone().applyMatrix4(this.pan.matrixWorld)
    this.cake.position.y += topY - box.min.y
  },

  playPourIntoPan(loss) {
    if (this._pourAnim) return
    const bowl = this.bowlA.group
    const batter = this.bowlA.contents.finalBatter
    // 第十轮：模具先从画面外左前方飞入。起点用世界坐标换算到蛋糕父级，
    // 避免转盘已经转过角度时入场方向乱跑。
    const cakeHomeY = this.cake.position.y
    this.cake.parent.updateMatrixWorld(true)
    const entryWorldY = this.cake.getWorldPosition(new THREE.Vector3()).y + .35
    const entryFrom = this.cake.parent.worldToLocal(new THREE.Vector3(-1.15, entryWorldY, .62))
    // 第十三轮：终点先回到转盘物理高度，实际落点由 alignPanToTurntable 逐帧对齐。
    const entryTo = new THREE.Vector3(0, cakeHomeY, 0)
    this._pourAnim = {
      start: Date.now(),
      loss,
      home: bowl.position.clone(),
      homeRot: bowl.rotation.clone(),
      rim: this.measureBowlRim(bowl),
      cakeHomeY,
      entryFrom,
      entryTo,
      turntableTopY: this.measureTurntableTopY(),
      landed: false,
      level0: batter.userData.fill ? batter.userData.fill.level : .063
    }
    this.cake.position.copy(entryFrom)
    this._pouring = true
    this._defaultView = true
    this.frameWork(true, PHASE_CAMERA_MS)
    if (this.whisk) this.whisk.visible = false
    this.cake.visible = true
    this.pan.visible = true
    this.setCakeAppearance(false)
    this.setBatterScaleY(.02)
    // 先按倒料起始比例算出“模具贴住转盘”的飞入落点，避免入场最后一帧穿盘。
    this.cake.position.copy(entryTo)
    this.alignPanToTurntable(this._pourAnim.turntableTopY)
    this._pourAnim.landingY = this.cake.position.y
    this.cake.position.copy(entryFrom)
    this.setData({ tip: '面糊入模中…' })
  },

  advancePourIntoPan(now) {
    const a = this._pourAnim
    if (!a) return
    const CARRY_MS = 800, FLY_MS = 600, POUR_MS = 1100, BACK_MS = 700, TILT = -1.2
    const elapsed = now - a.start
    if (elapsed < PHASE_CAMERA_MS) return
    const bowl = this.bowlA.group
    const batter = this.bowlA.contents.finalBatter
    let mold = this.cake.getWorldPosition(new THREE.Vector3())
    let pourPos = new THREE.Vector3(mold.x - .2, mold.y + .25, mold.z)
    const targetScale = 1 - (a.loss / 100) * 0.6
    const t1 = elapsed - PHASE_CAMERA_MS
    // 第十轮：模具从画面外沿弧线飞到碗旁指定位置，完全到位后才进入端碗/倾倒。
    if (t1 < FLY_MS) {
      const u = t1 / FLY_MS
      const e = u * u * (3 - 2 * u)
      this.cake.position.lerpVectors(a.entryFrom, new THREE.Vector3(0, a.landingY, 0), e)
      this.cake.position.y += .10 * Math.sin(Math.PI * e)
      return
    }
    if (!a.landed) {
      a.landed = true
      this.cake.position.set(0, a.landingY, 0)
      this.alignPanToTurntable(a.turntableTopY)
      mold = this.cake.getWorldPosition(new THREE.Vector3())
      pourPos.set(mold.x - .2, mold.y + .25, mold.z)
    }
    const t2 = t1 - FLY_MS
    if (t2 < CARRY_MS) {
      const u = t2 / CARRY_MS
      const e = u * u * (3 - 2 * u)
      bowl.position.lerpVectors(a.home, pourPos, e)
      bowl.position.y += .06 * Math.sin(Math.PI * e)
      bowl.rotation.z = a.homeRot.z + TILT * e
      this.alignPanToTurntable(a.turntableTopY)
      return
    }
    const t3 = t2 - CARRY_MS
    if (t3 < POUR_MS) {
      const u = t3 / POUR_MS
      bowl.position.copy(pourPos)
      bowl.rotation.z = a.homeRot.z + TILT
      updateBowlFill(batter, a.level0 + (.008 - a.level0) * u)
      this.setBatterScaleY(Math.max(.02, targetScale * u))
      this.alignPanToTurntable(a.turntableTopY)
      mold = this.cake.getWorldPosition(new THREE.Vector3())
      this.updateBatterStream(bowl, mold, null, 0xf2e3bd, a.rim)
      return
    }
    if (!a.filled) {
      a.filled = true
      this.seatFilledPan(a)
    }
    const t4 = t3 - POUR_MS
    this.hideBatterStream()
    if (t4 < BACK_MS) {
      const u = t4 / BACK_MS
      const e = u * u * (3 - 2 * u)
      bowl.position.lerpVectors(pourPos, a.home, e)
      bowl.position.y += .05 * Math.sin(Math.PI * e)
      bowl.rotation.z = a.homeRot.z + TILT * (1 - e)
      // 模具在倒完时已经落稳，只有碗回位。
      return
    }
    this.finishPourIntoPan()
  },

  seatFilledPan(a) {
    this.setBatterScaleY(1 - (a.loss / 100) * .6)
    this.cake.position.set(0, a.landingY, 0)
    this.alignPanToTurntable(a.turntableTopY)
    this.cake.updateMatrixWorld(true)
  },

  finishPourIntoPan() {
    const a = this._pourAnim
    if (!a) return
    this._pourAnim = null
    this._pouring = false
    this._defaultView = false
    const bowl = this.bowlA.group
    bowl.position.copy(a.home)
    bowl.rotation.copy(a.homeRot)
    this.seatFilledPan(a)
    updateBowlFill(this.bowlA.contents.finalBatter, .008)
    this.hideBatterStream()
    // 第十轮：倒料后不再需要打蛋器，先归位并保持隐藏。
    // 若这里恢复可见，即使已归位，玩家仍会看到它从无到有闪一下。
    // 下一次真正进入翻拌阶段时由 finishMeringuePour / onRestart 恢复显隐。
    if (this.whisk) {
      this.whisk.position.copy(this.whiskHome)
      this.whisk.rotation.copy(this.whiskHomeRot)
      this.whisk.visible = false
    }
    this.cake.visible = true
    this.pan.visible = true
    this.setCakeAppearance(false)
    const loss = Math.round(a.loss || 0)
    this.advancePhase({
      phase: 'bake',
      stirProgress: 0,
      stages: buildStages('bake'),
      tip: loss > 3
        ? '面糊已入模，但消泡 ' + loss + '%，蛋糕会偏矮。点「开始烤胚」'
        : '面糊装好模了，可以进烤箱了。'
    })
  },

  // ---------- 第六轮补：蛋白霜倒入蛋黄糊（碗端过去往下倒） ----------
  // 以同一条时间曲线控制出料和接料，回程让镜头留在翻拌碗。
  playPourMeringue() {
    if (this._meringueAnim) return
    const bowl=this.bowlB.group, foam=this.bowlB.contents.foam
    const yolk=this.bowlA.contents.yolkBatter
    const target=this.bowlA.group.position
    this._meringueAnim={
      start:Date.now(), home:bowl.position.clone(), homeRot:bowl.rotation.clone(),
      rim:this.measureBowlRim(bowl), level0:foam.userData.fill.level,
      base:yolk.userData.fill.level, color:yolk.material.color.clone(),
      focus:this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(this.camera.position.distanceTo(bowl.position)).add(this.camera.position),
      above:target.clone().add(new THREE.Vector3(-.182,.238,0)),
      land:target.clone(), look:target.clone()
    }
    this.cameraMove=null
    this._pouring=true
    if (this.whisk) this.whisk.visible=false
    this.bowlB.contents.peaks.visible=false
    this.setData({tip:'把蛋白霜倒入蛋黄糊中…'})
  },

  advancePourMeringue(now) {
    const a=this._meringueAnim
    if (!a) return
    const t=now-a.start
    if (t>=2760) return this.finishMeringuePour()
    const smooth=n=>{const x=clamp(n,0,1);return x*x*(3-2*x)}
    const carry=smooth(t/820), back=smooth((t-2040)/720)
    const u=clamp((t-820)/1220,0,1), flow=smooth(u), rise=smooth((u-.07)/.93)
    const bowl=this.bowlB.group, target=this.bowlA.group.position
    const foam=this.bowlB.contents.foam, yolk=this.bowlA.contents.yolkBatter
    const mix=this.bowlA.contents.finalBatter
    const travel=carry-back
    bowl.position.lerpVectors(a.home,a.above,travel)
    bowl.position.y+=.058*Math.sin(Math.PI*travel)
    bowl.rotation.z=a.homeRot.z-(.83*smooth((t-410)/410)+.43*flow)*(1-smooth((t-2040)/420))
    a.look.copy(target)
    a.look.x-=.075*(1-back)
    a.look.y+=.142-.085*back
    a.look.lerp(a.focus,1-carry)
    this.camera.lookAt(a.look)
    this.yaw=this.camera.rotation.y
    this.pitch=this.camera.rotation.x
    if (t<820) return
    if (t>=2040) {
      this.hideBatterStream()
      foam.visible=yolk.visible=false
      mix.visible=true
      updateBowlFill(mix,.063)
      return
    }
    const level=a.base+(.063-a.base)*rise
    updateBowlFill(foam,.009+(a.level0-.009)*(1-flow))
    foam.visible=u<.97
    updateBowlFill(yolk,level)
    yolk.material.color.copy(a.color).lerp(mix.material.color,rise)
    a.land.copy(target)
    a.land.y+=level-.003
    a.land.x+=.015-.022*flow
    this.updateBatterStream(bowl,null,a.land,0xfff8e9,a.rim,u)
  },

  finishMeringuePour() {
    const a = this._meringueAnim
    if (!a) return
    this.bowlA.contents.yolkBatter.material.color.copy(a.color)
    updateBowlFill(this.bowlA.contents.finalBatter,.063)
    this._meringueAnim = null
    this._pouring = false
    this._defaultView = false
    const bowl = this.bowlB.group
    bowl.position.copy(a.home)
    bowl.rotation.copy(a.homeRot)
    this.hideBatterStream()
    // 原 onFoldTap 的瞬间收尾移到这里：蛋白碗清空，蛋黄碗切换为拌匀面糊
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
    // 本帧的常规搅拌更新早于倾倒收尾，先定位到新碗，避免旧碗上闪现一帧。
    if (this.whisk) {
      this.advanceStirMotion(Date.now())
      this.whisk.visible = true
    }
  },

  ensureBatterStream() {
    if (this._batterStream) return this._batterStream
    // 第六轮：等粗点串改为锥形渐变液柱网格。沿原抛物线取 21 个截面 × 8 个圆周点，
    // 半径从碗沿粗口 0.018 线性收到落点细尾 0.005，叠加时间波动形成流体蠕动感。
    const SEG = 20, RADIAL = 8
    const count = (SEG + 1) * RADIAL
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3))
    const indices = []
    for (let s = 0; s < SEG; s++) {
      for (let r = 0; r < RADIAL; r++) {
        const a = s * RADIAL + r
        const b = s * RADIAL + (r + 1) % RADIAL
        const c = (s + 1) * RADIAL + r
        const d = (s + 1) * RADIAL + (r + 1) % RADIAL
        indices.push(a, c, b, b, c, d)
      }
    }
    geometry.setIndex(indices)
    // 补2：先填一条默认竖直圆管再算法线，否则受光材质缺 normal 属性会渲染成黑色
    const initPos = geometry.attributes.position
    let iv = 0
    for (let si = 0; si <= SEG; si++) {
      const u = si / SEG
      for (let ri = 0; ri < RADIAL; ri++) {
        const a = ri / RADIAL * Math.PI * 2
        initPos.setXYZ(iv++, Math.cos(a) * .02, u, Math.sin(a) * .02)
      }
    }
    geometry.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({ color: 0xf2e3bd, roughness: .5, transparent: true, opacity: .96, depthWrite: false })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.visible = false
    this.scene.add(mesh)
    this._batterStream = { mesh, seg: SEG, radial: RADIAL, thick: .02, thin: .006 }
    return this._batterStream
  },

  // 实测碗口半径与沿口高度（包围盒）：不同碗型不能共用写死的碗沿锚点，
  // 否则液柱起点会落进碗身，看起来像从碗底直接倒出来。须在碗处于 upright 姿态时测量。
  measureBowlRim(group) {
    const box = new THREE.Box3().setFromObject(group)
    const width = box.max.x - box.min.x
    return { r: width * .5 * 1.02, top: (box.max.y - group.position.y) * .95 }
  },

  // target/color/rimLocal 为可选：target 覆盖落点（蛋白霜倒入用，落点是蛋黄碗液面），
  // color 设液柱颜色，rimLocal 覆盖碗沿锚点（各碗实测值）。后三个不传时行为与第六轮版一致。
  updateBatterStream(bowl, mold, target, color, rimLocal, flow) {
    const s = this.ensureBatterStream()
    if (color) s.mesh.material.color.setHex(color)
    const rimAnchor = rimLocal || { r: .112, top: .078 }
    // 液柱中心线两段式（真实倒液：先贴内壁滑向低沿，再翻沿下落）：
    // 段1 内壁滑行（u<0.4）：起点 P0 在可见内壁的液面高度（0.45r/0.75top），
    //   控制点鼓向低沿侧壁（0.85r/0.35top），二次贝塞尔贴着内壁滑到沿口最低点，既有贴壁感又看得见。
    // 段2 翻沿下落（u>=0.4）：沿口 → 目标，抛物线，上粗下细。
    let lip = null, lipAngle = 0
    for (let i = 0; i < 16; i++) {
      const ang = i / 16 * Math.PI * 2
      const p = bowl.localToWorld(new THREE.Vector3(Math.cos(ang) * rimAnchor.r, rimAnchor.top, Math.sin(ang) * rimAnchor.r))
      if (!lip || p.y < lip.y) { lip = p; lipAngle = ang }
    }
    const outDir = new THREE.Vector3(lip.x - bowl.position.x, 0, lip.z - bowl.position.z).normalize()
    // 出液点向外+向上抬出碗沿顶边，保证内壁段与下落段在沿口处视觉连续不断裂
    lip.addScaledVector(outDir, target ? .004 : s.thick * 1.1)
    lip.y += s.thick * .3
    const p0 = bowl.localToWorld(new THREE.Vector3(Math.cos(lipAngle) * rimAnchor.r * .45, rimAnchor.top * .75, Math.sin(lipAngle) * rimAnchor.r * .45))
    const ctrl = bowl.localToWorld(new THREE.Vector3(Math.cos(lipAngle) * rimAnchor.r * .85, rimAnchor.top * .35, Math.sin(lipAngle) * rimAnchor.r * .85))
    if (target) {
      const y=this.bowlB.contents.foam.userData.fill.level
      p0.copy(bowl.localToWorld(new THREE.Vector3(.025,y-.004,0)))
      ctrl.copy(bowl.localToWorld(new THREE.Vector3(.084,.036,0)))
    }
    const tx = target ? target.x : mold.x
    const ty = target ? target.y : mold.y + BATTER_CAKE_H * this.cake.scale.y + .012
    const tz = target ? target.z : mold.z
    const pos = s.mesh.geometry.attributes.position
    const time = Date.now() / 1000
    const SPLIT = .4
    let v = 0
    for (let si = 0; si <= s.seg; si++) {
      const k=si/s.seg
      const tail=target ? clamp((flow-.89)/.11,0,1) : 0
      const u=target ? tail+(clamp(flow/.09,0,1)-tail)*k : k
      let cx, cy, cz
      if (u < SPLIT) {
        const t = u / SPLIT, it = 1 - t
        cx = it * it * p0.x + 2 * it * t * ctrl.x + t * t * lip.x
        cy = it * it * p0.y + 2 * it * t * ctrl.y + t * t * lip.y
        cz = it * it * p0.z + 2 * it * t * ctrl.z + t * t * lip.z
      } else {
        const t = (u - SPLIT) / (1 - SPLIT)
        cx = lip.x + (tx - lip.x) * t
        cz = lip.z + (tz - lip.z) * t
        cy = lip.y + (ty - lip.y) * t * t
      }
      const width=target ? (.017-.009*u)*Math.min(1,flow*14,(1-flow)*12)*(.72+.48*Math.sin(Math.PI*flow)) : s.thick*(1-u)+s.thin*u
      const r = width * (1 + .08 * Math.sin(time * 10 + u * 6))
      for (let ri = 0; ri < s.radial; ri++) {
        const a = ri / s.radial * Math.PI * 2
        // 流体沿碗壁转弯时维持横截面，避免沿口变成一张薄片。
        const bend=target ? 1.34*Math.max(0,1-Math.abs(u-.4)*4) : 0
        pos.setXYZ(v++,cx+Math.cos(a)*r*Math.cos(bend),cy+Math.cos(a)*r*Math.sin(bend),cz+Math.sin(a)*r)
      }
    }
    pos.needsUpdate = true
    s.mesh.geometry.computeVertexNormals() // 顶点每帧蠕动，法线跟着重算，保证受光正确
    s.mesh.visible = true
  },

  hideBatterStream() {
    if (this._batterStream) this._batterStream.mesh.visible = false
  },

  // ---------- 任务三：烤箱门 + 模具飞入/飞出 ----------
  // 门的四个部件（玻璃、把手、两个把手座）挂到一个底铰链枢轴上，绕组内 X 轴开合。
  ensureOvenDoor() {
    if (this._ovenDoor) return this._ovenDoor
    if (!this.oven || !this.oven.group) return null
    const group = this.oven.group
    const pivot = new THREE.Group()
    pivot.name = 'oven_door_pivot'
    pivot.position.set(0, .05, .185)
    group.add(pivot)
    ;['oven_door_glass', 'oven_handle', 'oven_handle_mount', 'oven_handle_mount001'].forEach(name => {
      const part = group.getObjectByName(name)
      if (part) pivot.attach(part)
    })
    this._ovenDoor = pivot
    return pivot
  },

  setOvenDoor(angle) {
    const pivot = this.ensureOvenDoor()
    if (pivot) pivot.rotation.x = angle
  },

  ovenWindowWorld(front) {
    return this.oven.group.localToWorld(new THREE.Vector3(0, .125, front))
  },

  // 第十一轮：镜头沿烤箱正面方向跟在蛋糕后 1.0m，并从蛋糕上方 0.72m 俯看。
  ovenFollowView() {
    const target = this.cake.getWorldPosition(new THREE.Vector3())
    target.y += .04
    const front = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(this.oven.group.getWorldQuaternion(new THREE.Quaternion()))
      .normalize()
    const position = target.clone().addScaledVector(front, 1.0)
    position.y += .72
    return { target, position }
  },

  // 蛋糕位置每帧变化；有插值时更新终点，无插值时直接贴住跟随机位。
  updateOvenFollowView() {
    if (!this._ovenFollow || !this.cake || !this.oven || !this.oven.group || !this.camera) return
    const view = this.ovenFollowView()
    if (this.cameraMove) {
      this.cameraMove.to.copy(view.position)
      this.cameraMove.toRotation.setFromRotationMatrix(
        new THREE.Matrix4().lookAt(view.position, view.target, this.camera.up))
    } else {
      this.camera.position.copy(view.position)
      this.camera.lookAt(view.target)
      this.yaw = this.camera.rotation.y
      this.pitch = this.camera.rotation.x
      this.camera.updateMatrixWorld()
    }
  },

  playOvenIn() {
    if (this._ovenAnim) return
    // 记录蛋糕在转盘下的原始局部变换；出炉时要用它还原（此时蛋糕已挂在场景下，不能现取）。
    this._cakeHome = {
      parent: this.cake.parent,
      pos: this.cake.position.clone(),
      rot: this.cake.rotation.clone(),
      scale: this.cake.scale.clone()
    }
    const a = this._ovenAnim = {
      kind: 'in',
      start: Date.now(),
      parent: this._cakeHome.parent,
      localPos: this._cakeHome.pos,
      localRot: this._cakeHome.rot,
      localScale: this._cakeHome.scale
    }
    this._ovenFocus = true
    this._ovenFollow = true
    this.scene.attach(this.cake)
    // 第九轮：进炉不再缩放蛋糕，保留第七轮的模具撑高补偿，避免模具被消泡高度压扁。
    a.from = this.cake.position.clone()
    // 门口停在玻璃前方，避免原尺寸蛋糕穿门；关门时再隐藏。
    a.to = this.ovenWindowWorld(.45)
    this.frameWork(true, PHASE_CAMERA_MS)
    this.setData({ tip: '烤箱门打开，模具送入烤箱…' })
  },

  playOvenOut() {
    if (this._ovenAnim) return
    const home = this._cakeHome || {
      parent: this.turntable,
      pos: this.cake.position.clone(),
      rot: this.cake.rotation.clone(),
      scale: this.cake.scale.clone()
    }
    this._cakeHome = home
    const a = this._ovenAnim = {
      kind: 'out',
      start: Date.now(),
      parent: home.parent,
      localPos: home.pos,
      localRot: home.rot,
      localScale: home.scale
    }
    this._ovenFocus = true
    this._ovenFollow = true
    this.scene.attach(this.cake)
    a.from = this.ovenWindowWorld(.45)
    a.to = home.parent.localToWorld(home.pos.clone())
    this.cake.position.copy(a.from)
    // 第九轮：全程保持原尺寸，开门到一半才显示，避免穿过关着的门。
    this.cake.scale.copy(a.localScale)
    // 同样保留模具撑高补偿，出炉全程模具都是完整圆筒。
    this.cake.visible = false
    this.frameWork(true, PHASE_CAMERA_MS)
    this.setData({ tip: '出炉：模具回到转盘…' })
  },

  advanceOvenAnim(now) {
    const a = this._ovenAnim
    if (!a) {
      this.updateOvenFollowView()
      return
    }
    const OPEN_MS = 500, FLY_MS = 900, CLOSE_MS = 500, DOOR_OPEN = 1.75
    const elapsed = now - a.start
    const cake = this.cake
    if (elapsed < OPEN_MS) {
      const u = elapsed / OPEN_MS
      this.setOvenDoor(DOOR_OPEN * (u * u * (3 - 2 * u)))
      if (a.kind === 'out' && u >= .45) cake.visible = true
      this.updateOvenFollowView()
      return
    }
    const t2 = elapsed - OPEN_MS
    if (t2 < FLY_MS) {
      const u = t2 / FLY_MS
      const e = u * u * (3 - 2 * u)
      this.setOvenDoor(DOOR_OPEN)
      cake.position.lerpVectors(a.from, a.to, e)
      cake.position.y += .08 * Math.sin(Math.PI * e)
      // 第九轮：进出炉都不缩放；门前端点 + 关门/开门遮挡代替原来的缩小消失。
      // 保留消泡造成的高度比例，不能用 setScalar 把蛋糕强行拉回等高。
      cake.scale.copy(a.localScale)
      this.updateOvenFollowView()
      return
    }
    const t3 = t2 - FLY_MS
    if (t3 < CLOSE_MS) {
      const u = t3 / CLOSE_MS
      this.setOvenDoor(DOOR_OPEN * (1 - u * u * (3 - 2 * u)))
      // 门快关上时隐藏，避免露出无内腔的烤箱；出炉时已在开门阶段显示。
      if (a.kind === 'in' && u >= .75) cake.visible = false
      this.updateOvenFollowView()
      return
    }
    this.finishOvenAnim()
    this.updateOvenFollowView()
  },

  finishOvenAnim() {
    const a = this._ovenAnim
    if (!a) return
    this._ovenAnim = null
    this.setOvenDoor(0)
    // 第八/九轮：入炉结束后继续在门口跟随；出炉结束才清除关注并回转盘。
    this._ovenFocus = a.kind === 'in'
    this._ovenFollow = a.kind === 'in'
    const cake = this.cake
    if (a.kind === 'in') {
      cake.visible = false
      this.startBaking()
      return
    }
    a.parent.attach(cake)
    cake.position.copy(a.localPos)
    cake.rotation.copy(a.localRot)
    cake.scale.copy(a.localScale)
    // 第七轮：出炉归位后恢复模具撑高补偿（消泡时蛋糕体矮、模具完整）
    this.setBatterScaleY(cake.scale.y)
    cake.visible = true
    this._cakeHome = null
    this.frameWork(true, PHASE_CAMERA_MS)
    this.playCoolDown()
  },

  // ---------- 烤胚 ----------
  onBake() {
    if (this.data.phase !== 'bake' || this.preheatTimer || this._ovenAnim) return
    // N7 烤箱预热：真实戚风必须提前预热到 150°C 左右，这里用一段纯表现的前置提示
    this.setData({ preheating: true, tip: '烤箱预热中…升到 150°C 就把模具送进去' })
    this.preheatTimer = setTimeout(() => {
      this.preheatTimer = null
      this.setData({ preheating: false })
      // 任务三：预热完先开门 → 模具飞入 → 关门，全部播完才开始烘烤计时。
      this.playOvenIn()
    }, 1200)
  },

  startBaking() {
    this.cake.visible = false
    // R6：炉内暖光从暗色起，由 advanceOvenGlow 随烘烤进度平滑渐变到目标亮色。
    this.applyOvenLight(0)
    this._ovenGlow = { from: Date.now(), duration: BAKE_MS, dir: 1 }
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

  // R6 增强件：门光晕 + 台面暖光斑 + 门玻璃通透度。
  // 都是加色混合的贴片，不新增灯光、不开实时阴影，烘烤结束后隐藏，不占 draw call。
  ensureOvenGlowExtras() {
    if (this._ovenExtras || !this.oven || !this.oven.group) return this._ovenExtras
    const group = this.oven.group
    const size = 64
    const data = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1) - .5, v = y / (size - 1) - .5
        const falloff = Math.max(0, 1 - Math.hypot(u, v) * 2)
        const a = falloff * falloff
        const i = (y * size + x) * 4
        data[i] = 255 * a
        data[i + 1] = 190 * a
        data[i + 2] = 112 * a
        data[i + 3] = 255
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    tex.magFilter = tex.minFilter = THREE.LinearFilter
    tex.generateMipmaps = false
    tex.needsUpdate = true
    const make = (w, h, name) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({
          map: tex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
          depthWrite: false, toneMapped: false
        })
      )
      mesh.name = name
      mesh.visible = false
      mesh.renderOrder = 2
      return mesh
    }
    // 门光晕：贴在门玻璃前面、把手后面，亮起时在门框外圈形成一圈暖色溢光
    const halo = make(.62, .42, 'oven-glow-halo')
    halo.position.set(0, .125, .192)
    // 台面暖光斑：平铺在烤箱正前方的台面上（烤箱底面就是台面高度）
    const pool = make(.9, .56, 'oven-glow-pool')
    pool.rotation.x = -Math.PI / 2
    pool.position.set(0, .003, .44)
    group.add(halo, pool)
    const glass = group.getObjectByName('oven_door_glass')
    const glassMat = glass ? (Array.isArray(glass.material) ? glass.material[0] : glass.material) : null
    this._ovenExtras = {
      tex, halo, pool, glassMat,
      glassOpacity: glassMat && typeof glassMat.opacity === 'number' ? glassMat.opacity : OVEN_GLASS_OPACITY_DARK
    }
    return this._ovenExtras
  },

  // 把炉内发光、状态灯、门玻璃、门光晕、台面暖光斑一次性设到 k（0=暗，1=亮）。
  applyOvenLight(k) {
    this.oven.glowMat.color.copy(OVEN_GLOW_DARK).lerp(OVEN_GLOW_LIT, k)
    this.oven.lampMat.color.copy(OVEN_LAMP_DARK).lerp(OVEN_LAMP_LIT, k)
    const x = this.ensureOvenGlowExtras()
    if (!x) return
    if (x.glassMat) x.glassMat.opacity = OVEN_GLASS_OPACITY_DARK + (OVEN_GLASS_OPACITY_LIT - OVEN_GLASS_OPACITY_DARK) * k
    x.halo.material.opacity = OVEN_HALO_OPACITY * k
    x.pool.material.opacity = OVEN_POOL_OPACITY * k
    x.halo.visible = x.pool.visible = k > .01
  },

  // R6：烤箱灯光渐变。烘烤期间随时间从暗到亮，出炉后从亮回暗；
  // 两端都用 ease-in-out，暖色调为主，炉内发光与状态灯同步变化。
  advanceOvenGlow(now) {
    const a = this._ovenGlow
    if (!a || !this.oven || !this.oven.glowMat) return
    const t = Math.min(1, (now - a.from) / a.duration)
    const ease = t * t * (3 - 2 * t)
    const k = a.dir > 0 ? ease : 1 - ease
    this.applyOvenLight(k)
    if (t >= 1) this._ovenGlow = null
  },

  finishBake() {
    this.clearBakeTimers()
    this.sponge.visible = true
    this.remainder.visible = false
    this.slices.forEach(slice => { slice.visible = false })
    // 倒扣要连着模具做，冷却结束才脱模
    this.pan.visible = true
    this.setCakeAppearance(true)
    // R6：出炉时灯光从亮端渐变回暗端，不再一次性跳变。
    this._ovenGlow = { from: Date.now(), duration: OVEN_FADE_MS, dir: -1 }
    // 任务三：先开门 → 模具飞回转盘 → 关门，再接 N7 出炉震模 + 倒扣冷却。
    this.playOvenOut()
  },

  // 震模排气（上下轻震三次）→ 连模倒扣冷却（翻面静置）→ 翻回正位 → 脱模
  playCoolDown() {
    this.setData({ cooling: true, tip: '出炉！先震模排气，再连模倒扣冷却，戚风才不会回缩' })
    const start = Date.now()
    const SHAKE_MS = 600, INVERT_MS = 1500, RETURN_MS = 500
    const total = SHAKE_MS + INVERT_MS + RETURN_MS
    // R7：倒扣绕 Z 轴翻 180°。原先 lift 只取模具高度（≈0.145），但翻到 90°~133° 时
    // 圆筒侧壁的半径（0.157）会扫到台面，实际需要抬升 0.2137，差额 6.9cm 就是穿模来源。
    // 这里按当前角度实时解析计算「让最低点恰好贴台面」所需的高度，不再用固定值。
    const homeY = this.cake.position.y
    this.cakeHomeY = homeY
    // 在蛋糕局部坐标内取模壁、底片和顶冠的实际轮廓。避免转盘角度放大
    // 世界包围盒，也覆盖低于原点的底片、超出模口的顶冠和消泡后的纵向缩放。
    this.cake.updateMatrixWorld(true)
    const inverse = this.cake.matrixWorld.clone().invert()
    const point = new THREE.Vector3(), profile = new Map()
    for (const part of [this.pan, this.panBottom, this.sponge]) {
      if (!part) continue
      const transform = inverse.clone().multiply(part.matrixWorld)
      const vertices = part.geometry.attributes.position
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(transform).multiply(this.cake.scale)
        const y = Math.round(point.y * 1e6) / 1e6
        profile.set(y, Math.max(profile.get(y) || 0, Math.abs(point.x)))
      }
    }
    const liftFor = angle => {
      const s = Math.abs(Math.sin(angle)), c = Math.cos(angle)
      let lift = 0
      for (const [y, radius] of profile) lift = Math.max(lift, radius * s - y * c)
      return lift + .0003
    }
    const tick = () => {
      if (this._disposed) { this.coolTimer = null; return }
      const elapsed = Date.now() - start
      if (elapsed >= total) {
        this.cake.position.y = homeY
        this.cake.rotation.z = 0
        this.pan.visible = false
        if (this.panBottom) this.panBottom.visible = false
        this.coolTimer = null
        this.setData({ cooling: false })
        this.advancePhase({
          phase: 'nozzlePlace',
          bakeProgress: 100,
          stages: buildStages('nozzlePlace'),
          tip: '冷却脱模！先给裱花袋装花嘴：点「放入花嘴」'
        })
        return
      }
      if (elapsed < SHAKE_MS) {
        // 震模：三次衰减的上下抖动
        const t = elapsed / SHAKE_MS
        this.cake.position.y = homeY + Math.abs(Math.sin(t * Math.PI * 3)) * .012 * (1 - t)
      } else if (elapsed < SHAKE_MS + INVERT_MS) {
        // 倒扣：连模翻到 180° 并静置；模具底只在翻面时显示
        if (this.panBottom) this.panBottom.visible = true
        const t = Math.min(1, (elapsed - SHAKE_MS) / 400)
        const ease = t * t * (3 - 2 * t)
        const angle = Math.PI * ease
        this.cake.rotation.z = angle
        this.cake.position.y = homeY + liftFor(angle)
      } else {
        // 翻回正位
        const t = (elapsed - SHAKE_MS - INVERT_MS) / RETURN_MS
        const ease = t * t * (3 - 2 * t)
        const angle = Math.PI * (1 - ease)
        this.cake.rotation.z = angle
        this.cake.position.y = homeY + liftFor(angle)
      }
      this.coolTimer = setTimeout(tick, 16)
    }
    this.coolTimer = setTimeout(tick, 16)
  },

  // ---------- 装花嘴：放入 → 旋紧（装进袋子坐标系，保证同轴不脱节） ----------
  onNozzlePlace() {
    if (this.data.phase !== 'nozzlePlace' || this.nozzleAnim) return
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
    if (this.data.phase !== 'nozzleScrew' || this.nozzleAnim) return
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
    if (!this.data.ready || !this.camera) return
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
    if (!this.camera || !['wide', 'front', 'left', 'right', 'top', 'room'].includes(preset)) return
    this.cameraMove = null
    this.cameraPhase = this.data.phase
    if (preset === 'room') {
      // 全屋：固定机位 + 原地环视，覆盖主要空间并可转头看四墙
      this.workOrbit = null
      this.viewHome = ROOM_VIEW_HOME.clone()
      this.camera.position.copy(this.viewHome)
      this.camera.lookAt(ROOM_VIEW_TARGET)
      this.camera.updateMatrixWorld()
      this.yaw = this.camera.rotation.y
      this.pitch = this.camera.rotation.x
      this.setData({ viewMode: true, viewPanelOpen: true, viewPreset: preset })
      return
    }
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

  captureCheckpoint() {
    return {
        art:this.captureArt(),
        phase: this.data.phase,
        recipe: this.data.recipe,
        currentKey: this.data.currentKey,
        stirRatio: this.isStirPhase() ? clamp((this.stirAngle || 0) / STIR_TARGET,0,1) : 0,
        defoam: this.defoamValue || 0,
        eggsLeft: this.data.eggsLeft,
        sliceCount: this.data.sliceCount,
        turnSpeed: this.data.turnSpeed,
        creamLayers: this.creamLayers, fruitLayers: this.fruitLayers,
        coatCoverage:this.coatCoverage, order: this.data.order
    }
  },

  saveCheckpoint() {
    if (!this.data.ready || this.data.phase === 'result' || this.settled) return
    try {
      const checkpoint=this.captureCheckpoint()
      const text=JSON.stringify(checkpoint)
      if(text===this.lastCheckpointText)return
      const book=require('../../runtime/souvenir.js')
      if(this.quick){if(!book.save(wx,'practice',checkpoint))return}
      else {
        checkpoints.write(checkpoint,getApp().globalData.save)
        if(wx.progress&&!wx.progress.choices&&checkpoint.art)book.save(wx,'detail',{order:this.data.order,completed:getApp().globalData.save.completedOrders,phase:checkpoint.phase,art:checkpoint.art})
      }
      this.lastCheckpointText=text
    } catch (e) {wx.showToast({title:'未保存工序，请检查同步状态'})}
  },

  // 用已确认的配方和完成的动作重建两只碗，不重放磕蛋、加糖或倾倒动画。
  restorePrep(cp,recipe) {
    const phase = cp.phase
    const egg = recipe.find(row => row.key === 'eggs')
    const count = phase === 'weigh' ? clamp(Math.floor(egg.poured),0,egg.target) : egg.target
    const left = phase === 'weigh' ? egg.target : phase === 'separate'
      ? (Number.isInteger(cp.eggsLeft) ? clamp(cp.eggsLeft,1,egg.target) : egg.target) : 0
    const cracked = egg.target - left
    for (const row of recipe) if (row.key !== 'eggs' && row.poured > 0) this.updatePourVisual(row)
    for (let i=0; i<count; i++) this.flyEggToBowl(i)
    this.advanceEggFlights(Date.now()+1000)
    if (phase === 'weigh') {
      const selected = recipe.find(r=>r.key===cp.currentKey&&!r.confirmed) ||
        recipe.find(r=>!r.confirmed&&r.poured>0) || recipe.find(r=>!r.confirmed) || egg
      this.setData({recipe,currentKey:selected.key,...weighPanelData(selected),
        tip:'已恢复称料进度，继续称'+selected.name})
      return
    }
    const a=this.bowlA.contents,b=this.bowlB.contents
    for(let i=0;i<cracked;i++){
      this.consumeBowlEgg(i)
      const yolk=a.yolks.children[i]
      yolk.visible=true
      yolk.position.y=.043
      yolk.scale.y=.85
    }
    a.yolks.visible=cracked>0
    b.whites.visible=cracked>0
    if(cracked)updateBowlFill(b.whites,.009+.0045*cracked)
    const ratio=STIR_PHASES.includes(phase)&&Number.isFinite(cp.stirRatio)?clamp(cp.stirRatio,0,.9949):0
    const progress=Math.round(ratio*100)
    this.stirAngle=ratio*STIR_TARGET
    this._stirMotionAngle=this.stirAngle
    this.defoamValue=phase==='fold'&&Number.isFinite(cp.defoam)?clamp(cp.defoam,0,40):0
    this.setData({recipe,phase,subStep:SUB_STEP[phase],stages:buildStages(phase),
      currentKey:'eggs',...weighPanelData({...egg,poured:left}),eggsLeft:left,
      stirProgress:progress,defoam:Math.round(this.defoamValue),
      whipStage:phase==='whip'?whipStageText(progress):'',
      tip:'已恢复进度，继续'+PHASE_CUES[phase]})
    if(phase==='separate')return
    this.splitSugar()
    if(phase==='fold'){
      for(const bowl of [a,b])for(const mesh of Object.values(bowl))mesh.visible=false
      a.finalBatter.visible=true
      updateBowlFill(a.finalBatter,.063-this.defoamValue*.00025)
    }else{
      this.blendYolkBatter(phase==='yolkMix'?progress:100)
      if(phase==='whip')this.updateStirVisual(progress)
      if(phase==='foldReady'){
        b.whites.visible=false
        b.foam.visible=b.peaks.visible=true
        updateBowlFill(b.foam,.066)
        b.peaks.position.y=b.foam.userData.fill.level
        b.peaks.scale.y=1
        this.updateSugarPile(100)
      }
      this._pendingSugarNote=null
    }
    this.advanceStirMotion(Date.now())
    this.whisk.visible=true
  },

  // 备料恢复到已完成的动作；后续工序沿用原有的阶段断点。
  async restoreCheckpoint() {
    const cp = this.checkpoint
    if (!isValidCheckpoint(cp) || cp.phase === 'result') return
    if (isValidOrder(cp.order)) this.setData({ order: orders.normalizeOrder(cp.order) })
    let phase = cp.phase
    const revision = this.workRevision
    const validColor = key => creamChoices.find(c => c.key === key)
    this.creamLayers = {}
    this.fruitLayers = [{},{}]
    const recipe = normalizeRecipe(cp.recipe)
    if (SUB_STEP[phase]) {
      this.restorePrep(cp,recipe)
      return
    }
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
      const color = validColor(cp.creamLayers && cp.creamLayers[key]) || creamChoices[0]
      this.creamLayers[key] = color.key
      f.smooth.material.color.set(color.value)
      const record = cp.fruitLayers && cp.fruitLayers[i] || {}
      let slot = 0
      for (const fruit of VALID_FRUIT_KEYS) {
        if (Number.isFinite(record[fruit]) && record[fruit] > 0) this.fruitLayers[i][fruit] = Math.min(40, record[fruit])
      }
      for (const fruit of VALID_FRUIT_KEYS) {
        const count = this.fruitLayers[i][fruit] || 0
        for (let n = 0; n < count; n++) {
          if (slot >= FILLING_SLOT_COUNT) {
            console.warn('夹心材料超过可摆放数量，超出部分未重建', i, fruit)
            break
          }
          const item = createFruitModel(fruit, this.fruitAtlas, true)
          item.userData.type = fruit
          const [x, z] = fillingSlot(slot++)
          item.position.set(x, FILLING_REST_Y, z)
          f.fruits.add(item)
        }
      }
      f.smooth.material.alphaMap = null
      f.smooth.material.transparent = false
      f.smooth.material.alphaTest = 0
      f.smooth.visible = true
    }

    if (phase === 'bake' || phase === 'baking') {
      clearBowls()
      this.cake.visible = true
      this.pan.visible = true
      this.setCakeAppearance(false)
      this.setBatterScaleY(1)
      this.alignPanToTurntable(this.measureTurntableTopY())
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
      for(const i of [1,2])if(this.slices[i].geometry.userData.originalY)this.fitLayer(i,false)
      const count = cp.phase === 'slice' && Number.isInteger(cp.sliceCount) ? Math.max(0,Math.min(1,cp.sliceCount)) : 0
      if(count===1){
        this.sponge.visible = false
        this.remainder.visible = true
        this.slices.forEach(slice => { slice.visible = false })
        this.slices[2].visible = true
        const slice=this.slices[2];this.scene.attach(slice);slice.position.set(.34,COUNTER_TOP+this.SLICE_H*slice.scale.y/2+.001,.30)
      }
      this.setData({
        recipe, phase: 'slice', sliceCount: count, cutting:false, stages: buildStages('slice'),
        tip: count ? '已恢复第一刀，继续切第二刀' : '已恢复上次进度：蛋糕已烤好，从切片继续'
      })
      return
    }

    await this.initAssembly()
    // 重建夹心材料前等水果贴图就绪，否则恢复出来的材料只有基础色、与正常放置不一致
    if (this.fruitAtlasReady) await this.fruitAtlasReady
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
      s.position.set(x, COUNTER_TOP + this.SLICE_H*s.scale.y/2+.001, 0.3)
    }

    if (['pipe','deco','write'].includes(phase)) {
      const color = this.coatForOrder()
      this.creamLayers.coat = color.key
      this.styleCream(color)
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
        tip:this.quick?'柠檬：沿边缘挤 '+this.data.order.rosettes+' 朵花，留出中间写字。':'外层已抹平，点蛋糕边缘挤花'
      })
      let art=cp.art
      if(!art&&!this.quick&&wx.progress&&!wx.progress.choices){
        const local=require('../../runtime/souvenir.js').read(wx,'detail',null)
        if(local?.phase===phase&&local.completed===getApp().globalData.save.completedOrders&&JSON.stringify(local.order)===JSON.stringify(this.data.order))art=local.art
      }
      if(art)await this.restoreArt(art,phase)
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

    if((phase==='fill1Fruit'||phase==='fill2Fruit')&&cp.creamLayers&&cp.fruitLayers&&this.data.order.fillings?.length){
      const layer=phase==='fill1Fruit'?0:1
      if(!layer)parkSlice(1,-.34)
      parkSlice(2,.34)
      if(layer)solidFilling(0)
      solidFilling(layer)
      this.fruitCount=this.fillings[layer].fruits.children.length
      this.setData({recipe,phase,stages:buildStages(phase),fruitCount:this.fruitCount,
        fillingHint:this.fillingStatus(layer),tip:'已按种类恢复夹心，继续摆放或盖片'})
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

  // 烘烤 / 预热 / 冷却三个定时器与倒扣姿态的统一清理，四处复用
  clearBakeTimers() {
    if (this.bakeTimer) {
      clearInterval(this.bakeTimer)
      this.bakeTimer = null
    }
    if (this.preheatTimer) {
      clearTimeout(this.preheatTimer)
      this.preheatTimer = null
    }
    if (this.coolTimer) {
      clearTimeout(this.coolTimer)
      this.coolTimer = null
    }
    this.cakeHomeY = null
    if (this.panBottom) this.panBottom.visible = false
  },

  askRestart(){
    if(this.settled||this.phaseTransition||this.data.phase==='result')return
    wx.confirm({title:'重新做这一单？',content:'本单已做的步骤会清空，买过的材料保留。',confirmText:'重新做',cancelText:'继续做',success:r=>{
      if(!r.confirm||this.settled||this._hidden||this._disposed||this.phaseTransition)return
      if(this.quick){
        require('../../runtime/souvenir.js').save(wx,'practice',null)
        this.settled=true
        return wx.redirectTo({url:'/pages/kitchen/kitchen?practice=1&story='+(this.data.order.story||'welcome')+'&chapter='+(this.data.order.chapter??0)})
      }
      this.onRestart()
    }})
  },
  onRestart() {
    if(wx.progress){
      try{wx.progress.restart()}catch(e){return wx.showToast({title:'进度未保存，请稍后重试'})}
    }
    this.lastCheckpointText=null
    const hadViewPanel = this.data.viewPanelOpen
    // 任务二/三：动画播到一半就重做本单时，把碗、蛋糕、烤箱门归位，不留半途姿态。
    if (this._pourAnim) {
      const a = this._pourAnim
      this.bowlA.group.position.copy(a.home)
      this.bowlA.group.rotation.copy(a.homeRot)
      if (Number.isFinite(a.cakeHomeY)) this.cake.position.set(0, a.cakeHomeY, 0)
      this._pourAnim = null
      this._pouring = false
      this._defaultView = false
      this.hideBatterStream()
      if (this.whisk) this.whisk.visible = true
    }
    // 第六轮补：蛋白霜倒入动画播到一半就重做本单时，把蛋白碗归位、恢复尖角显隐。
    if (this._meringueAnim) {
      const ma = this._meringueAnim
      this.bowlA.contents.yolkBatter.material.color.copy(ma.color)
      this.bowlB.group.position.copy(ma.home)
      this.bowlB.group.rotation.copy(ma.homeRot)
      this._meringueAnim = null
      this._pouring = false
      this._defaultView = false
      this.hideBatterStream()
      if (this.whisk) this.whisk.visible = true
      if (this.data.phase === 'foldReady') this.bowlB.contents.peaks.visible = true
    }
    if (this._cakeHome) {
      // 蛋糕可能正飞在场景里或藏在炉内：按记录的原始局部变换挂回转盘。
      const h = this._cakeHome
      h.parent.attach(this.cake)
      this.cake.position.copy(h.pos)
      this.cake.rotation.copy(h.rot)
      this.cake.scale.copy(h.scale)
      // 第七轮：中断恢复后同步模具撑高补偿，避免模具半途缩放残留
      this.setBatterScaleY(this.cake.scale.y)
      this._cakeHome = null
    }
    this._ovenAnim = null
    this._ovenFocus = false
    this._ovenFollow = false
    this.setOvenDoor(0)
    clearTimeout(this.resultModalTimer)
    this.resultModalTimer = null
    // N7 震模倒扣动画可能停在半途：重做本单时把蛋糕姿态归位
    if (this.cake) {
      this.cake.rotation.z = 0
      if (this.cakeHomeY != null) this.cake.position.y = this.cakeHomeY
    }
    this.cakeHomeY = null
    if (this.panBottom) this.panBottom.visible = false
    this._sugarUsed = 0
    this.cancelCut()
    this.finishPhaseTransition(false)
    clearTimeout(this.paperTimer)
    this.settled = false
    if (this.data.pendingMaterial) this.onCancelPurchase()
    this.workRevision = (this.workRevision || 0)+1
    this.wishBearing = null
    if(!wx.progress)try { wx.removeStorageSync('cake_studio_checkpoint') } catch (e) {}
    this.checkpoint = null
    Object.keys(this.ingredients.contents || {}).forEach((k) => this.updateContainerLevel(k, 0))
    this.clearBakeTimers()
    this._ovenGlow = null
    this.stopPour()
    this.flourMotion=null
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
    // R3：重做本单时把鸡蛋送回蛋托原位，清掉进行中的飞行。
    this.eggFlights = []
    if (this.eggCrack) {
      const { index, home } = this.eggCrack
      this.bowlA.contents.yolks.children[index].position.copy(home)
      this.eggCrack = null
    }
    if (this.eggParts) this.eggParts.forEach(part => { part.visible = false })
    this.bowlA.contents.yolks.children.forEach(y => { y.scale.y = .55 })
    this.returnEggsToTray()
    this.cake.visible = false
    this.pan.visible = true
    this.sponge.visible = true
    this.remainder.visible = false
    this.slices.forEach(slice => { slice.visible = false })
    this.setCakeAppearance(false)
    this.sponge.scale.set(1, 1, 1)
    this.sponge.position.y = 0.07
    // R6：重做本单时把炉灯、门玻璃、光晕、台面光斑一起归到暗态。
    this.applyOvenLight(0)
    // R6：重做本单时取消进行中的灯光渐变，避免它把刚归位的暗色又拉亮。
    this._ovenGlow = null
    this.nozzleAttached = false
    this.nozzleAnim = null
    if (this.nozzlePivot) {
      this.bag.remove(this.nozzlePivot)
      this.nozzlePivot = null
    }
    this.scene.add(this.nozzle)
    this.nozzle.position.set(0.8, COUNTER_TOP + 0.01, COUNTER_Z + 0.32)
    this.nozzle.rotation.set(0, 0, Math.PI / 2)
    this.stirAngle = 0
    this._stirMotionAngle = 0
    this._lastStirAt = 0
    this.defoamValue = 0
    this.cameraMove = this.cutMotion = this.rework = null
    this.wishBearing = null
    this.creamLayers = {}
    this.appliedWish = ''
    this._wishRequest = (this._wishRequest || 0)+1
    this.cameraPhase = null
    this.workOrbit = null
    this.camera.position.copy(this.cameraHome)
    this.yaw = this.baseYaw
    this.pitch = this.basePitch
    this.resetRosetteMotion(true)
    this.setBatterScaleY(1)
    if (this.decoGroup) {
      disposeScene(this.decoGroup)
      this.decoGroup.clear()
    }
    if (this.outer.trim) this.outer.trim.visible = false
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
      ...freshWeighState(),
      eggsLeft: 4,
      stirProgress: 0,
      whipStage: '',
      defoam: 0,
      bakeProgress: 0,
      spreadProgress: 0,
      decorPanelOpen: false, decorPlacementKey: '', orderDetailsOpen: false, scoreDetailsOpen: false, orderBackdrop: '', wishInk: 'auto', wishBoard: 'cocoa', wishApplying: false,
      viewMode: false, cutting:false, reworking:false, appliedCream:'', materialNote:'', wishMode:'plaque', creamColor:'white', fruitType:'strawberry',
      viewPanelOpen: false, viewPreset: '',
      sliceCount: 0,
      layerBusy: false,
      fruitCount: 0,
      rosetteCount: 0,
      pipeBusy: false,
      decoCount: 0,
      wish: '', starterBonus: 0,
      resultModalOpen: false, resultModalLeaving: false, admireMode: false, resultBackdrop: '',
      tip: '选一种原料，按住倒入，到目标重量就松手。'
    }, () => {
      if (hadViewPanel) this.resizeCanvas().catch(error => console.warn('重做后恢复画布尺寸失败', error))
    })
    this.advancePhase({ phase: 'weigh' }, '蛋糕胚 · 圆形戚风')
  },

  // ---------- 触摸 ----------
  // 第四轮任务四：临时触摸诊断（排查完必须整体删除）。
  // 记录一次触摸的完整链路：事件是否到达、坐标、画布与视口尺寸、阶段、守卫、是否命中。
  noteDebug(kind, t, hit, note) {
    if (!DEBUG_TOUCH) return
    const now = Date.now()
    if (kind === 'move' && now - (this._debugAt || 0) < 400) return
    this._debugAt = now
    // 松手只追加一行，保留按下/拖动那行里最有用的命中信息
    if (kind === 'end') {
      this.setData({ debugLine: (this.data.debugLine || '') + ' ｜ ' + new Date().toTimeString().slice(0, 8) + ' 松手 gesture=' + (this.gesture ? this.gesture.kind : '-') })
      return
    }
    const d = this.data
    const r = this.canvasRect || {}
    const guards = []
    if (d.layerBusy) guards.push('layerBusy')
    if (d.reworking) guards.push('reworking')
    if (d.viewMode) guards.push('viewMode')
    if (this.sliceAnims && this.sliceAnims.length) guards.push('sliceAnims=' + this.sliceAnims.length)
    if (d.pendingMaterial) guards.push('pendingMaterial')
    const stamp = new Date().toTimeString().slice(0, 8)
    const base = stamp + ' ' + kind + ' 收到=是' +
      (t ? ' 坐标=(' + Math.round(t.x) + ',' + Math.round(t.y) + ')' : ' 坐标=无') +
      ' 阶段=' + d.phase +
      ' 画布=(' + Math.round(this.width || 0) + ',' + Math.round(this.height || 0) + ')' +
      ' rect=(' + Math.round(r.left || 0) + ',' + Math.round(r.top || 0) + ',' + Math.round(r.width || 0) + ',' + Math.round(r.height || 0) + ')' +
      ' 守卫=' + (guards.length ? guards.join('/') : '无') +
      ' 命中=' + (hit === null ? '-' : (hit ? '是' : '否')) +
      ' gesture=' + (this.gesture ? this.gesture.kind : '-') +
      (note ? ' ' + note : '')
    this.setData({ debugLine: base })
    if (kind !== 'start') return
    // 画布元素与视口的实际尺寸是否一致（只在按下时查一次）
    this.layoutQuery().in(this).select('#glcanvas').boundingClientRect().exec(res => {
      const el = res && res[0]
      if (!el || this._disposed) return
      const same = Math.abs(el.width - (r.width || 0)) < 1 && Math.abs(el.height - (r.height || 0)) < 1 && Math.abs(el.top - (r.top || 0)) < 1
      this.setData({ debugLine: this.data.debugLine + ' 元素rect=(' + Math.round(el.left) + ',' + Math.round(el.top) + ',' + Math.round(el.width) + ',' + Math.round(el.height) + ') ' + (same ? '尺寸一致' : '尺寸不一致') })
    })
  },

  assemblyBagHit(t) {
    if (this.raycaster.intersectObject(this.bag, true).length) return true
    // 手指压到袋缘时，触点中心可能落在网格外；只在拿袋子时容许约12px偏差。
    // 借用 assemblyHit 更新射线，不落笔；进入坯面后的奶油落点仍用原始触点。
    return [[-12,0],[12,0],[0,-12],[0,12],[-8,-8],[-8,8],[8,-8],[8,8]].some(([dx,dy]) => {
      this.assemblyHit({ x: t.x + dx, y: t.y + dy })
      return this.raycaster.intersectObject(this.bag, true).length > 0
    })
  },

  onTouchStart(e) {
    if (DEBUG_TOUCH) this.noteDebug('start', null, null, '入口')
    if (this.data.pendingMaterial || this.data.orderDetailsOpen || this.data.scoreDetailsOpen) {
      if (DEBUG_TOUCH) this.noteDebug('start', null, null, '被拦截:弹窗或待购材料')
      return
    }
    if (this.data.layerBusy) {
      if (DEBUG_TOUCH) this.noteDebug('start', null, null, '被拦截:layerBusy')
      wx.showToast({ title: '蛋糕片正在落位，请稍后再挤奶油', icon: 'none' })
      return
    }
    const t = this.canvasTouch(e)
    if (!t || !this.camera) {
      if (DEBUG_TOUCH) this.noteDebug('start', t, null, '被拦截:无坐标或无相机')
      return
    }
    if (DEBUG_TOUCH) this.noteDebug('start', t, null, '已取坐标')
    this._last = {x:t.x,y:t.y}
    this.gesture = null
    // 第十四轮：组装阶段按用户当前看到的画面做命中。若在这里 frameWork(false)，
    // 镜头会在按下瞬间跳到新机位，旧坐标落空、手势变 view，快速拖动就挤不出奶油。
    if ((this.cameraPhase !== this.data.phase || this.cameraMove) && !this.isAssemblyPhase()) this.frameWork(false)
    if (this.data.decorPanelOpen) {
      const placing = this.beginDecorDrag(t)
      this.gesture = { kind: placing ? 'decorPlace' : 'view', start: { x: t.x, y: t.y }, phase: this.data.phase }
      if (DEBUG_TOUCH) this.noteDebug('start', t, null, '进入背景装饰拖放')
      return
    }
    if (CAKE_PHASE.test(this.data.phase)) {
      const assembly = this.isAssemblyPhase()
      const jam=(this.data.phase.endsWith('Fruit') && this.data.fruitType==='jam') || (this.data.phase==='deco' && this.data.decoType==='jam')
      const tapOnly = this.data.phase.endsWith('Fruit') || ['pipe','deco'].includes(this.data.phase)
      const hit = !this.data.viewMode && (assembly ? this.assemblyHit(t) : tapOnly && this.finishingHit(t,true))
      this.gesture = {kind:hit ? (tapOnly ? 'tap' : 'paint') : 'view',start:{x:t.x,y:t.y},phase:this.data.phase}
      if(jam && hit){
        this.gesture.kind='jam'
        this.jamStroke=null
        if(assembly)this.assemblyTouch(t)
        else this.finishingTouch(t)
        return
      }
      // 袋身在坯面外：拿起袋子后等待进入坯面，不能把整段拖动锁成转视角。
      if (!hit && assembly && this.data.phase.endsWith('Pipe') && !this.data.viewMode &&
          this.bag.visible && this.assemblyBagHit(t)) this.gesture.kind = 'bagDrag'
      if (this.gesture.kind==='paint') this.assemblyTouch(t)
      if (DEBUG_TOUCH) this.noteDebug('start', t, !!hit, '蛋糕阶段 assembly=' + assembly + ' tapOnly=' + tapOnly)
      // R11：挤花按下就出第一朵（原来要等松手），并进入按住连挤；松手才停。
      if (this.data.phase === 'pipe' && hit) {
        this.gesture = { kind: 'pipeHold', start: { x: t.x, y: t.y }, last: { x: t.x, y: t.y }, phase: this.data.phase }
        this.finishingTouch(t, false)
        this.pipeHold = { x: t.x, y: t.y, next: Date.now() + PIPE_HOLD_MS }
      }
      return
    }
    if (this.isStirPhase()) {
      const bowl = this.currentBowl()
      this.stirCenter = bowl ? this.getStirCenter(bowl) : { x: this.width / 2, y: this.height / 2 }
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
    if (this.data.pendingMaterial || this.data.orderDetailsOpen || this.data.scoreDetailsOpen) {
      if (DEBUG_TOUCH) this.noteDebug('move', null, null, '被拦截:弹窗或待购材料')
      return
    }
    const t = this.canvasTouch(e)
    if (!t || !this._last || !this.camera) {
      if (DEBUG_TOUCH) this.noteDebug('move', t, null, '被拦截:无坐标或无上一坐标')
      return
    }
    if (DEBUG_TOUCH) this.noteDebug('move', t, null, '进入')

    // 已捕获的手势先处理。连挤只跟随触点，其他手势可在本次移动中切换。
    if (this.gesture) {
      const gesture = this.gesture
      if (gesture.phase !== this.data.phase) {
        if (DEBUG_TOUCH) this.noteDebug('move', t, null, '手势阶段与当前阶段不一致，丢弃')
        return
      }
      if(gesture.kind==='jam'){
        if(this.isAssemblyPhase())this.assemblyTouch(t)
        else this.finishingTouch(t)
      } else if (gesture.kind === 'pipeHold') {
        gesture.last = { x: t.x, y: t.y }
      } else {
        if (gesture.kind === 'decorPlace') {
          gesture.last = t
          this.advanceDecorDrag()
        }
        // 拿袋后进入坯面即可落笔。普通转视角只有起点附近能转为涂抹。
        if (gesture.kind === 'bagDrag' && this.assemblyHit(t)) gesture.kind = 'paint'
        if (gesture.kind === 'tap' && Math.hypot(t.x - gesture.start.x, t.y - gesture.start.y) > TOUCH_TAP_SLOP) gesture.kind = 'view'
        if (gesture.kind === 'view' && !this.data.decorPanelOpen && this.isAssemblyPhase() && !this.data.viewMode &&
            Math.hypot(t.x - gesture.start.x, t.y - gesture.start.y) <= 28 && this.assemblyHit(t)) gesture.kind = 'paint'

        if (gesture.kind === 'paint') this.assemblyTouch(t)
        if (gesture.kind === 'view') this.dragCamera(t.x - this._last.x, t.y - this._last.y)
        if (DEBUG_TOUCH) this.noteDebug('move', t, gesture.kind === 'paint', '手势=' + gesture.kind)
      }
      this._last = { x: t.x, y: t.y }
      return
    }

    // 未捕获手势时，画圈按碗心算角度，其余拖动按相邻触点转视角。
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
    if(this._coverage)this._coverage.prev=null
    const g = this.gesture
    this.jamStroke=null
    if (DEBUG_TOUCH) this.noteDebug('end', null, null, '松手')
    if (this.creamStroke) this.creamStroke.release = Date.now()
    // R11：松手即停止按住连挤。
    this.pipeHold = null
    if (g && g.kind==='tap' && g.phase===this.data.phase && (!e || e.type!=='touchcancel')) {
      if (this.isAssemblyPhase()) this.assemblyTouch(g.start)
      else this.finishingTouch(g.start)
    }
    if (g && g.kind === 'decorPlace') {
      if (g.phase === this.data.phase && e?.type !== 'touchcancel') this.placeDecorAt(g.last || g.start)
      else this.cancelDecorDrag()
    }
    this.gesture = this._last = this.stirCenter = null
  },

  onResetView() {
    if (!this.camera) return
    this.onTouchEnd({ type: 'touchcancel' })
    this.decorReturnView = null
    if (this.data.decorMiddleView) this.setData({ decorMiddleView: false })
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
    const rect = await new Promise(resolve => this.layoutQuery().in(this).select('.canvas-viewport').boundingClientRect().exec(result => resolve(result[0])))
    if (this._disposed || !this.webglRenderer || !rect || !rect.width || !rect.height) return
    this.canvasRect = rect
    if (this.width === rect.width && this.height === rect.height) return
    this.width = rect.width
    this.height = rect.height
    this.setData({
      canvasWidth: rect.width + 'px', canvasHeight: rect.height + 'px',
      canvasRect: { width: this.width, height: this.height, dpr: this.dpr }
    })

    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    const move = this.cameraMove
    if (!deferFrame) {
      this.frameWork(!!move, move ? Math.max(1, move.duration - (Date.now() - move.start)) : PHASE_CAMERA_MS)
    }
  },

  onUnload() {
    clearTimeout(this.cloudTimer)
    this.cancelCut()
    this.finishPhaseTransition()
    // 任务二/三：动画播到一半就离开，直接跳到结束态，保证存下的断点是完整阶段。
    if (this._pourAnim) this.finishPourIntoPan()
    if (this._meringueAnim) this.finishMeringuePour()
    if (this._ovenAnim) this.finishOvenAnim()
    // 从操作台直接返回会销毁页面，onHide 不保证触发；销毁前保存未结算单
    this.saveCheckpoint()
    this.dispose()
  },

  onHide() {
    this._hidden = true
    if (this.data.pendingMaterial) this.onCancelPurchase()
    this.cancelCut()
    this.finishPhaseTransition()
    // 任务二/三：动画播到一半切后台，直接跳到结束态，回来不用重看一遍。
    if (this._pourAnim) this.finishPourIntoPan()
    if (this._meringueAnim) this.finishMeringuePour()
    if (this._ovenAnim) this.finishOvenAnim()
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
    if(!this.data.ready)return
    this.startRenderLoop()
    this.onResize()
    // 从商城回来：刷新布置与可选购材料
    if (this.decorGroup) this.refreshDecor()
    this.buildOptions()
  },

  // 相机局部 Z 轴的水平主分量决定墙面。
  syncFacingWall() {
    const q = this.camera.quaternion
    const x = 2 * (q.x * q.z + q.w * q.y)
    const z = 1 - 2 * (q.x * q.x + q.y * q.y)
    if (Math.abs(x) + Math.abs(z) < 1e-5) return
    const wallIndex = Math.abs(x) > Math.abs(z) ? (x > 0 ? 1 : 3) : (z > 0 ? 2 : 4)
    if (this.data.wallIndex === wallIndex) return
    const now = Date.now()
    if (now - (this._wallHighlightAt || 0) < 501) return
    this._wallHighlightAt = now
    this.setData({ wallIndex })
  },

  onOpenDecor() {
    if (!this.data.ready) return
    if (this.data.pendingMaterial) this.onCancelPurchase()
    if (this.data.decorPanelOpen) return this.onResetView()
    this.onTouchEnd({ type: 'touchcancel' })
    this.decorPreviewKey = null
    this.setData({ decorPanelOpen: true, wallIndex:0, decorPlacementKey: '', decorMiddleView: false, viewMode: false, viewPanelOpen: false, viewPreset: '' }, () => {
      this.resizeCanvas(true).then(() => this.frameWork(true)).catch(error => console.warn('布置预览画布尺寸失败', error))
    })
  },

  onPreviewDecor(e) {
    const key = e.currentTarget.dataset.key
    if (!this.data.environmentOptions.some(item => item.key === key && item.on)) return
    this.decorPreviewKey = key
    this.onTouchEnd({ type: 'touchcancel' })
    this.decorReturnView = null
    this.setData({ decorPlacementKey: '', decorMiddleView: false })
    this.frameWork(true)
  },

  onSelectDecorPosition(e) {
    const key = e.currentTarget.dataset.key
    if (!this.data.decorPanelOpen || !this.data.environmentOptions.some(item => item.key === key && item.on && item.movable)) return
    this.onTouchEnd({ type: 'touchcancel' })
    const selecting = this.data.decorPlacementKey !== key
    this.decorPreviewKey = key
    const wall=getApp().globalData.save.artPositions?.[key]?.wallId || 'back'
    this.setData({ decorPlacementKey: selecting ? key : '',wallIndex:selecting?['left','back','right','front'].indexOf(wall)+1:0 })
    this.frameWork(true)
  },

  onToggleDecorMiddleView() {
    if (!this.data.decorPanelOpen || !this.camera) return
    this.onTouchEnd({ type: 'touchcancel' })
    this.cameraMove = this.workOrbit = null
    if (this.data.decorMiddleView && this.decorReturnView) {
      const saved = this.decorReturnView
      this.camera.position.copy(saved.position); this.camera.quaternion.copy(saved.quaternion)
      this.yaw = saved.yaw; this.pitch = saved.pitch; this.viewHome = saved.home
      this.decorReturnView = null
      this.setData({ decorMiddleView: false })
    } else {
      this.decorReturnView = { position: this.camera.position.clone(), quaternion: this.camera.quaternion.clone(), yaw: this.yaw, pitch: this.pitch, home: (this.viewHome || this.cameraHome).clone() }
      this.viewHome = new THREE.Vector3(0, 1.45, .8)
      this.camera.position.copy(this.viewHome); this.camera.lookAt(new THREE.Vector3(-2, 1.45, -1))
      this.yaw = this.camera.rotation.y; this.pitch = this.camera.rotation.x
      this.setData({ decorMiddleView: true })
    }
    this.cameraPhase = this.data.phase
    this.camera.updateMatrixWorld()
  },

  beginDecorDrag(t) {
    this.cancelDecorDrag()
    let key = this.data.decorPlacementKey
    if (!key && this.decorGroup) {
      this.scene.updateMatrixWorld(true); this.camera.updateMatrixWorld()
      this.raycaster.setFromCamera(new THREE.Vector2(t.x / this.width * 2 - 1, 1 - t.y / this.height * 2), this.camera)
      const frames = this.decorGroup.children.filter(o => ART_LAYOUT[o.name])
      const hit = this.raycaster.intersectObjects(frames, true)[0]
      for (let node = hit?.object; node && node !== this.decorGroup; node = node.parent) if (ART_LAYOUT[node.name]) { key = node.name; break }
    }
    if (!key) return false
    if(this.data.decorPlacementKey!==key)this.setData({ decorPlacementKey: key })
    // 顶视机位只见工作台。已选画框时回到它所在墙面，再开始挪动。
    if (this.workOrbit && this.workOrbit.sphere.phi < .5) {
      this.decorPreviewKey = key
      this.frameWork(false)
    }
    const frame = this.decorGroup?.getObjectByName(key)
    if (frame) this.decorDragFrame = { frame, position: frame.position.clone(), quaternion: frame.quaternion.clone() }
    this.previewDecorAt(t)
    return true
  },

  cancelDecorDrag() {
    const saved = this.decorDragFrame
    if (saved) { saved.frame.position.copy(saved.position); saved.frame.quaternion.copy(saved.quaternion) }
    this.decorDragFrame = this.decorDragPoint = null
  },

  onWallTab(e) {
    if(!this.data.ready)return
    const key=this.data.decorPlacementKey
    if(!key)return wx.showToast({title:'先点挂画的「改位置」',icon:'none'})
    const current=getApp().globalData.save
    const point=across(THREE,this,key,['left','back','right','front'][Number(e.currentTarget.dataset.wall)],current.artPositions||{},false)
    if(!point)return wx.showToast({title:'这面墙暂时放不下',icon:'none'})
    const frame=this.decorGroup.getObjectByName(key)
    if(!frame)return
    this.decorDragPoint=point
    this.placeDecorAt()
  },
  advanceDecorDrag(now = Date.now()) {
    const drag = this.gesture
    if (drag?.kind !== 'decorPlace' || !drag.last || !this.data.decorPanelOpen || !this.decorDragFrame) return
    const { x, y } = drag.last
    const edge = Math.min(48, this.width * .12)
    const distance = Math.min(x, this.width - x)
    const speed = y >= 0 && y <= this.height && distance < edge
      ? Math.sign(x - this.width / 2) * clamp(1 - distance / edge, 0, 1) * 1.35 : 0
    if (speed) {
      const elapsed = drag.edgeSpeed ? clamp(now - drag.panAt, 0, 50) : 0
      this.yaw = THREE.MathUtils.euclideanModulo(this.yaw - speed * elapsed / 1000 + Math.PI, Math.PI * 2) - Math.PI
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
      this.camera.updateMatrixWorld()
    }
    drag.edgeSpeed = speed
    drag.panAt = now
    this.previewDecorAt(speed ? { x: clamp(x, 0, this.width), y } : drag.last)
  },
  decorWallPoint(t) {
    const key = this.data.decorPlacementKey
    if (!key) return null
    const found = wallPointFromTouch(THREE, this, t)
    if (!found) return null
    const positions = getApp().globalData.save?.artPositions || {}
    const drag = this.gesture
    const entering = drag?.edgeSpeed && drag.edgeWall !== found.wallId && this.decorDragPoint?.wallId !== found.wallId
    if (drag?.edgeSpeed) drag.edgeWall = found.wallId
    if (legal(THREE, this, key, found.point, positions, found.center)) return found.point
    if (!entering) return null
    const start = clamp(found.point.x, -1.7, 1.7)
    for (let step = 0; step <= 36; step++) {
      const offset = Math.ceil(step / 2) * (step % 2 ? -.2 : .2)
      for (const height of [found.point.y, 1.36, 2.3, .55]) {
        const candidate = { wallId: found.wallId, x: start + offset, y: height }
        if (legal(THREE, this, key, candidate, positions)) return candidate
      }
    }
    return null
  },
  previewDecorAt(t) {
    const frame = this.decorDragFrame?.frame
    const wall=this.gesture?.last && tabAt(this,t)
    const point=wall ? across(THREE,this,this.data.decorPlacementKey,wall,getApp().globalData.save?.artPositions||{},false)
      : this.gesture?.edgeSpeed ? this.decorWallPoint(t)
      : slideAlongWall(this,t,this.gesture?.last && frame,this.decorWallPoint) ||
        (this.gesture?.last ? escapeOverlap(THREE,this,this.data.decorPlacementKey,t,getApp().globalData.save?.artPositions||{},this.decorDragFrame) : null)
    if (!point && this.gesture?.edgeSpeed) return this.decorDragPoint
    this.decorDragPoint = point
    if (point && frame) {
      const pose = artTransform(this.data.decorPlacementKey, { [this.data.decorPlacementKey]: point })
      frame.position.fromArray(pose.position); frame.rotation.set(0, pose.yaw, 0)
    }
    return point
  },

  placeDecorAt(t) {
    const key = this.data.decorPlacementKey, point = this.decorDragPoint
    if (!point) { this.cancelDecorDrag(); return wx.showToast({ title: '请选门窗、柜架之外的墙面空白处', icon: 'none' }) }
    const app = getApp()
    const result = storage.setArtPosition(app.globalData.save || {}, key, point.x, point.y, point.wallId)
    if (result.error) { this.cancelDecorDrag(); return wx.showToast({ title: result.error, icon: 'none' }) }
    this.decorDragFrame = this.decorDragPoint = null
    app.globalData.save = result.save
    this.setData({ decorPlacementKey: '',wallIndex:['left','back','right','front'].indexOf(point.wallId)+1 })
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
    const environmentOptions = storage.environmentOptions(save)
      .map(item => ({ ...item, movable: !!ART_LAYOUT[item.key] }))
    const active = {}
    for (const item of environmentOptions) active[item.key] = item.on
    const positions = save.artPositions || {}
    const layout = JSON.stringify([active, positions])
    if (!this._decorLoading && this.environmentLayout !== layout) {
      applyDecor(THREE, this.decorGroup, active, this.decorTextures, this.kitchenAssets, positions)
      this.contactShadows?.setCabinet(!!active.cabinet)
      this.environmentLayout = layout
    }
    this.setData({ environmentOptions }, () => {
      if (typeof afterUpdate === 'function') afterUpdate()
    })
  },

  selectMaterial(key, options, field) {
    const option = options.find(item => item.key === key)
    if (!option || this.data.pendingMaterial) return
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
    for (const fruit of BASE_FRUITS) {
      if (!decoOptions.some(item => item.key === fruit.key)) {
        decoOptions.push({ ...fruit, owned: true, freeAccent: true })
      }
    }
    const missing = orders.missingItems(order, save)
    this.setData({
      order, fillingOptions, decoOptions, creamColors: creamChoices, coatName: this.coatForOrder(order).name,
      fruitType: fillingOptions.find(item => item.key === this.data.fruitType && item.owned)?.key || fillingOptions.find(item => item.owned)?.key || '',
      decoType: decoOptions.find(item => item.key === this.data.decoType && item.owned)?.key || decoOptions.find(item => item.owned)?.key || '',
      missingCost: missing.reduce((sum, item) => sum + item.price, 0),
      missingNames: missing.map(item => item.name).join('、')
    })
  },

  onSelectCreamColor(e) {
    const key = e.currentTarget.dataset.key
    const color = creamChoices.find((c) => c.key === key)
    if (!color || !['fill1Pipe', 'fill2Pipe'].includes(this.data.phase) || this.data.reworking) return
    // 只更新当前层材质，不重置已完成的覆盖范围。
    if (this.data.appliedCream) {
      for (const target of this.currentTargets()) {
        target.smooth.material.color.set(color.value)
        target.ridge.material.color.set(color.value)
      }
      this.creamColorValue = color.value
    }
    this.setData({creamColor:key, appliedCream:this.data.appliedCream ? key : '', materialNote:''})
  },

  dispose() {
    this._disposed = true
    this._scale = null
    // 任务二/三：动画对象与液柱随页面一起释放
    this._pourAnim = null
    this._meringueAnim = null
    this._ovenAnim = null
    this._pouring = false
    this._defaultView = false
    this._ovenFocus = false
    this._ovenFollow = false
    this.hideBatterStream()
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
    this.clearBakeTimers()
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
      try { this.display.release(this) } catch (e) {}
      this.webglRenderer = null
    }
  }
}))
