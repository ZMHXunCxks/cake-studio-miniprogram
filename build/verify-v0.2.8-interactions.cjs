const assert = require('node:assert/strict')
const storage = require('../miniprogram/core/storage.js')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { getItem } = require('../miniprogram/core/catalog.js')
const app = { globalData: {} }
let stored, toast, cannotWrite = false, count = 0
global.getApp = () => app
global.wx = {
  setStorageSync(key, value) { if (cannotWrite) throw new Error('disk full'); stored = value },
  showToast(options) { toast = options.title }
}
let page
global.Page = definition => { page = definition }
require('../miniprogram/pages/kitchen/kitchen.js')
const order = {
  cream: 'white', fruit: 'chocolate', fruitName: '巧克力碎', wish: '生日快乐',
  fillings: [{ key: 'chocolate', name: '巧克力碎', count: 4 }],
  decorations: [{ key: 'bunny', name: '棉花兔糖偶', count: 1 }, { key: 'candle', name: '蜡烛', count: 2 }]
}
function setup(coins = 500) {
  app.globalData.save = { ...storage.DEFAULT_SAVE, coins, owned: [], envOn: {} }
  const p = Object.create(page)
  p.data = { ...page.data, order, phase: 'fill1Fruit' }
  p.setData = patch => Object.assign(p.data, patch)
  p.decoGroup = new THREE.Group()
  p.buildOptions()
  stored = toast = undefined
  return p
}
function choose(p) {
  p.onSelectFruit({ currentTarget: { dataset: { type: 'chocolate' } } })
}
function answer(p, confirm) {
  if (confirm) p.onConfirmPurchase(); else p.onCancelPurchase()
}
function check(name, run) { run(); console.log('PASS', name); count++ }
check('取消、连点弹窗均没有扣款', () => {
  const p = setup()
  choose(p); const first = p.purchaseContext; choose(p)
  assert.ok(first); assert.equal(p.purchaseContext, first); answer(p, false)
  assert.equal(stored, undefined); assert.equal(p.data.fruitType, '')
})
check('余额不足与存储失败不改余额、选中项或所有权', () => {
  const p = setup(70); choose(p); answer(p, true)
  assert.match(toast, /10/); assert.equal(stored, undefined)
  app.globalData.save.coins = 500
  cannotWrite = true
  try { choose(p); answer(p, true) } finally { cannotWrite = false }
  assert.equal(p.data.fruitType, ''); assert.equal(app.globalData.save.coins, 500)
  assert.deepEqual(app.globalData.save.owned, [])
})
check('重试购买成功、重复选择免费、购买不形成落料', () => {
  const p = setup()
  choose(p); answer(p, true); choose(p)
  assert.equal(JSON.parse(stored).coins, 420); assert.deepEqual(app.globalData.save.owned, ['chocolate'])
  assert.equal(p.data.fruitType, 'chocolate'); assert.equal(p.data.fruitCount, 0)
  assert.equal(storage.purchase(app.globalData.save, 'chocolate').save.inventory.chocolate, 4)
})
check('旧订单的迟到确认不会在重做后扣款', () => {
  const p = setup(); choose(p); p.workRevision = 1; answer(p, true)
  assert.equal(stored, undefined)
})
check('多品种顶饰逐项核数，奶油花和买过的物品均不计入', () => {
  const p = setup(); p.data.phase = 'deco'
  app.globalData.save.owned = ['bunny']
  const add = (type, isDecoration) => { const mesh = new THREE.Group(); mesh.userData = {type,isDecoration}; p.decoGroup.add(mesh) }
  add('candle', true); add('candle', false); add('bunny', true); add('bunny', true)
  p.onFinishDeco(); assert.equal(p.data.phase, 'deco'); assert.match(toast, /1.*蜡烛/)
  add('candle', true); p.onFinishDeco(); assert.equal(p.data.phase, 'write')
})
check('没有顶饰要求的普通单可直接写字', () => {
  const p = setup(); p.data.phase = 'deco'; p.data.order = { ...order, decorations: [] }
  p.onFinishDeco(); assert.equal(p.data.phase, 'write')
})
check('原禁区的一侧现可挤花，正中仍能留给落款', () => {
  const p = setup(); p.data.phase = 'pipe'; p.turntable = new THREE.Group()
  p.pipeQueue = []; p.pipeMotion = {}; p.finishingHit = point => ({point})
  p.finishingTouch(new THREE.Vector3(.091, 0, .003)); assert.equal(p.pipeQueue.length, 1)
  p.finishingTouch(new THREE.Vector3(0, 0, .003)); assert.equal(p.pipeQueue.length, 1)
})
check('旧收纳柜已购且已启用的存档直接显示冰箱', () => {
  const p = setup()
  const save = { ...app.globalData.save, owned: ['cabinet'], envOn: {cabinet: true} }
  assert.equal(getItem('cabinet').price, 1800)
  assert.ok(storage.environmentOptions(save).some(item => item.name === '双门冰箱' && item.on))
  assert.equal(storage.purchase(save,'cabinet').save, save)
})
console.log('通过 '+count+' 项交互回归')
