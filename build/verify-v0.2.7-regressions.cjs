const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { CATALOG, WISH_INKS } = require('../miniprogram/core/catalog.js')
const orders = require('../miniprogram/core/orders.js')
const { evaluateCake } = require('../miniprogram/core/scoring.js')
const storage = require('../miniprogram/core/storage.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')
const { createFruitModel } = require('../miniprogram/pages/kitchen/core/fruit-models.js')
const { radiusAt, updateBowlFill } = require('../miniprogram/pages/kitchen/core/bowl-fill.js')
const { createLoop, disposeRenderer } = require('../miniprogram/pages/kitchen/core/gl-adapter.js')
const stored = {}
global.wx = { getStorageSync: key => stored[key], setStorageSync: (key, value) => { stored[key] = value }, removeStorageSync: key => { delete stored[key] }, showToast() {} }
const app = { globalData: { save: { ...storage.DEFAULT_SAVE } } }
global.getApp = () => app
global.Page = config => { global.pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')
const kitchenPage = pageConfig
let passed = 0
function check(name, fn) { fn(); passed++; console.log('PASS', name) }
check('小程序自带 renderer 字段不会被当成 WebGL 对象提前绘制', () => {
  const p = Object.create(kitchenPage)
  p.renderer = 'webview'
  p.startRenderLoop()
  assert.equal(p.stopLoop, undefined)
})
check('退出预览时兼容 Three.js 未启用浏览器动画上下文，其他释放错误仍报告', () => {
  let released = false
  assert.doesNotThrow(() => disposeRenderer({ dispose() { released = true; throw new TypeError("Cannot read properties of null (reading 'cancelAnimationFrame')") } }))
  assert.ok(released)
  assert.throws(() => disposeRenderer({ dispose() { throw new Error('other disposal failure') } }), /other disposal failure/)
})
let seed = 9627
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
const recipe = [{ name: '面粉', poured: 126, target: 120, tol: 10 }, { name: '牛奶', poured: 64, target: 60, tol: 6 }]
function correctInput(order) {
  return { order, recipe, defoam: 10, coverage: 86,
    fruitLayers: [0, 1].map(() => Object.fromEntries(order.fillings.map(item => [item.key, item.count]))),
    creamLayers: { fill1: order.cream, fill2: order.cream, coat: order.cream },
    decorationCounts: Object.fromEntries(order.decorations.map(item => [item.key, item.count])),
    rosettes: order.rosettes, wish: order.wish }
}
for (const coins of [0, 79, 179, 180, 300, 499, 500, 799, 800, 3000]) check(coins + ' 金币：500 单均可负担且合格报酬高于商品解锁价', () => {
  for (let i = 0; i < 500; i++) {
    const save = { coins, owned: i % 2 ? [] : ['pudding', 'cat', 'banana'] }
    const order = orders.createOrder(save, random)
    const cost = orders.missingItems(order, save).reduce((sum, item) => sum + item.price, 0)
    assert.ok(cost <= coins)
    if (coins < orders.SIMPLE_BALANCE) {
      assert.equal(order.fillings.length, 0); assert.equal(order.decorations.length, 0)
      assert.equal(order.cream, 'white'); assert.equal(order.rosettes, 2)
    }
    const result = evaluateCake(correctInput(order))
    assert.equal(result.score, 100); assert.equal(result.stars, 3)
    assert.ok(result.successful && result.coins > cost && result.coins > order.materialValue)
  }
})
const order = orders.normalizeOrder({ version: 2, fruit: 'kiwi', fruitName: '奇异果', fillings: [{ key: 'kiwi', name: '奇异果', count: 2 }, { key: 'peach', name: '蜜桃果肉', count: 2 }], decorations: [{ key: 'bunny', name: '棉花兔糖偶', count: 1 }], cream: 'pink', creamName: '草莓粉', wish: '生日快乐', rosettes: 4 })
check('评分分项合计 100，合理称量误差、少量消泡和合格抹面不扣分', () => {
  const result = evaluateCake(correctInput(order))
  assert.equal(result.details.reduce((sum, row) => sum + row.max, 0), 100)
  assert.ok(result.details.every(row => row.deduction === 0))
})
for (const [label, mutate, key] of [
  ['漏放第二层夹心', input => { input.fruitLayers[1].peach = 0 }, 'filling'],
  ['放错夹心材料', input => { input.fruitLayers[0].chocolate = 2 }, 'filling'],
  ['缺少顾客顶饰', input => { input.decorationCounts = {} }, 'decoration'],
  ['放入额外装饰', input => { input.decorationCounts.cat = 1 }, 'decoration'],
  ['外层奶油错色', input => { input.creamLayers.coat = 'white' }, 'cream'],
  ['祝福未实际写入', input => { input.wish = '' }, 'wish'],
  ['抹面明显不足', input => { input.coverage = 30 }, 'coat'],
  ['过度翻拌消泡', input => { input.defoam = 40 }, 'craft']
]) check(label + '：给出对应扣分原因及质量结算', () => {
  const input = correctInput(order); mutate(input)
  const result = evaluateCake(input), detail = result.details.find(row => row.key === key)
  assert.ok(detail.deduction > 0 && detail.reason.length > 5)
  assert.equal(result.score, result.details.reduce((sum, row) => sum + row.earned, 0))
  assert.ok(result.coins >= 40)
})
check('旧订单保留原有水果、奶油和祝福要求', () => {
  const old = orders.normalizeOrder({ fruit: 'strawberry', fruitName: '草莓', cream: 'blue', creamName: '海盐蓝', wish: '天天开心' })
  assert.equal(old.fillings[0].count, 4); assert.equal(old.fillings[0].key, 'strawberry')
  assert.equal(old.wish, '天天开心')
})
check('3000 金币旧通知展示即消费，重载不再出现也不改变余额', () => {
  const save = { ...storage.DEFAULT_SAVE, completedOrders: 1, coins: 3190, starterRewardClaimed: true, starterRewardNotice: true }
  const first = storage.consumeStarterNotice(save)
  assert.equal(first.show, true); assert.equal(first.save.coins, 3190)
  assert.equal(storage.consumeStarterNotice(storage.load()).show, false)
  assert.equal(storage.load().starterRewardClaimed, true)
})
check('按顾客需求显示材料，待解锁项保持禁用且不混入背景商品', () => {
  const p = Object.create(kitchenPage)
  p.data = { order }; p.setData = patch => Object.assign(p.data, patch)
  app.globalData.save = { ...storage.DEFAULT_SAVE, coins: 1000, owned: ['kiwi', 'cat'] }
  p.buildOptions()
  assert.deepEqual(p.data.fillingOptions.map(item => item.key), ['kiwi', 'peach'])
  assert.deepEqual(p.data.decoOptions.map(item => item.key), ['bunny'])
  assert.equal(p.data.fillingOptions[1].owned, false)
  assert.equal(p.data.missingCost, CATALOG.find(i=>i.key==='peach').price + CATALOG.find(i=>i.key==='bunny').price)
})
const context = buildKitchen(THREE)
for (const name of ['yolkBatter', 'finalBatter']) check(name + ' 体积网格始终处于蛋黄碗内', () => {
  const mesh = context.bowlA.contents[name]
  updateBowlFill(mesh, mesh.userData.fill.level, 2.4, 1)
  const vertices = mesh.geometry.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    assert.ok(Math.hypot(vertices.getX(i), vertices.getZ(i)) <= radiusAt(mesh.userData.fill.profile, vertices.getY(i)) + .0001)
    assert.ok(vertices.getY(i) < .075)
  }
})
for (const progress of [0, 25, 55, 80, 100]) check(progress + '% 蛋白霜：贴合碗形且不穿过碗沿', () => {
  const mesh = context.bowlB.contents.foam, level = .029 + progress / 100 * .037
  updateBowlFill(mesh, level, 1.3, 1)
  const positions = mesh.geometry.attributes.position
  let maxRadius = 0
  for (let i = 0; i < positions.count; i++) {
    const radius = Math.hypot(positions.getX(i), positions.getZ(i))
    maxRadius = Math.max(maxRadius, radius)
    assert.ok(radius <= radiusAt(mesh.userData.fill.profile, positions.getY(i)) + .0001)
    assert.ok(positions.getY(i) < .085)
  }
  assert.ok(radiusAt(mesh.userData.fill.profile, level) - maxRadius < .0011)
})
check('搅动输入改变打蛋器位置和糊面，松手后动画衰减', () => {
  const p = Object.assign(Object.create(kitchenPage), context)
  p.data = { phase: 'yolkMix' }
  p.whiskHome = p.whisk.position.clone(); p.whiskHomeRot = p.whisk.rotation.clone()
  p._lastStirAt = Date.now(); p._stirMotionAngle = 0
  p.advanceStirMotion(Date.now()); const before = p.whisk.position.clone()
  p._stirMotionAngle = 1.2; p.advanceStirMotion(Date.now())
  assert.ok(p.whisk.position.distanceTo(before) > .02)
})
for (const key of ['kiwi', 'banana', 'peach', 'pineapple', 'cookie', 'pudding']) check(key + '：夹心模型有体积，图片已生成并可纳包', () => {
  const model = createFruitModel(key, null, true)
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3())
  assert.ok(size.y > .001 && size.y <= .013)
  const file = path.join(__dirname, '../miniprogram', CATALOG.find(item => item.key === key).image)
  assert.ok(fs.existsSync(file) && fs.statSync(file).size > 1000)
})
check('铭牌字体色含淡蓝，所有商品图片都存在', () => {
  assert.ok(WISH_INKS.some(item => item.key === 'lightBlue' && item.css === '#add8ef'))
  for (const item of CATALOG) assert.ok(fs.existsSync(path.join(__dirname, '../miniprogram', item.image)))
})
check('成绩原子保存并累计蛋糕数、订单数、平均分样本，重复出品不重复记账', () => {
  const p = Object.create(kitchenPage), input = correctInput(order)
  p.data = { ...input, phase: 'write', wishApplying: false, rosetteCount: order.rosettes }
  p.setData = patch => Object.assign(p.data, patch)
  p.fruitLayers = input.fruitLayers; p.creamLayers = input.creamLayers
  p.appliedWish = order.wish; p.coatCoverage = input.coverage
  p.decoGroup = new THREE.Group()
  const model = new THREE.Group(); model.userData = { isDecoration: true, type: 'bunny' }; p.decoGroup.add(model)
  app.globalData.save = { ...storage.DEFAULT_SAVE, completedOrders: 4, totalCakes: 4, ratingCount: 2, totalScore: 180, starterRewardClaimed: true, coins: 500, inventory: { kiwi: 2, peach: 2 } }
  p.onProduce(); const save = app.globalData.save
  assert.equal(save.completedOrders, 5); assert.equal(save.totalCakes, 5)
  assert.equal(save.ratingCount, 3); assert.equal(save.totalScore, 280)
  assert.equal(p.data.score, 100); assert.ok(save.coins > 900)
  p.onProduce(); assert.equal(app.globalData.save, save)
})
;(async () => {
  let frames = 0
  const stop = createLoop({ requestAnimationFrame: () => 1, cancelAnimationFrame() {} }, () => frames++)
  await new Promise(resolve => setTimeout(resolve, 150))
  check('原生 RAF 暂停时保底绘制，停止后不再渲染', () => assert.ok(frames >= 1))
  stop(); const count = frames
  await new Promise(resolve => setTimeout(resolve, 150)); assert.equal(frames, count)
  fs.writeFileSync(path.join(__dirname, 'verification-v0.2.7-regressions.json'), JSON.stringify({ pass: true, checks: passed }, null, 2))
  console.log('通过 ' + passed + ' 项，失败 0 项')
})().catch(error => { console.error(error); process.exitCode = 1 })
