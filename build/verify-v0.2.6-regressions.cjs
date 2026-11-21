const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')
const { setBagPressure } = require('../miniprogram/pages/kitchen/core/bag-pressure.js')
const { createFruitModel } = require('../miniprogram/pages/kitchen/core/fruit-models.js')
const { createDecorationModel } = require('../miniprogram/pages/kitchen/core/cake-decor.js')
const { ART_LAYOUT, applyDecor } = require('../miniprogram/pages/kitchen/core/scene-decor.js')
const { CATALOG } = require('../miniprogram/core/catalog.js')
const storage = require('../miniprogram/core/storage.js')
const stored = {}
const app = { globalData: { save: storage.load ? storage.DEFAULT_SAVE : {} } }
global.getApp = () => app
global.wx = {
 getStorageSync: key => stored[key],
 setStorageSync: (key, value) => { stored[key] = value },
 removeStorageSync: key => { delete stored[key] },
 showToast() {}
}
global.Page = config => { global.pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')
let passed = 0
function check(name, run) { run(); passed++; console.log('PASS', name) }

check('首次完成之前不发初始奖励', () => {
 const save = { ...storage.DEFAULT_SAVE, coins: 19 }
 assert.equal(storage.withStarterReward(save).amount, 0)
 assert.equal(storage.withStarterReward(save).save.coins, 19)
})
check('首次完成的奖励和标记一起入账，重复加载保持金额', () => {
 const save = { ...storage.DEFAULT_SAVE, coins: 126, completedOrders: 1 }
 const first = storage.ensureStarterReward(save)
 assert.equal(first.coins, 1126)
 assert.equal(first.starterRewardNotice, true)
 assert.equal(first.starterRewardClaimed, true)
 assert.equal(storage.ensureStarterReward(first).coins, 1126)
 assert.equal(storage.load().coins, 1126)
})
check('老玩家补领一次，后续订单不会重发', () => {
 const old = { ...storage.DEFAULT_SAVE, coins: 98, completedOrders: 5 }
 const first = storage.withStarterReward(old)
 assert.equal(first.amount, 1000)
 assert.equal(storage.withStarterReward({ ...first.save, completedOrders: 6 }).amount, 0)
})
check('初始奖励写入失败时保持原金额，重试后仅增加一次', () => {
 const save = { ...storage.DEFAULT_SAVE, coins: 125, completedOrders: 1 }
 const write = wx.setStorageSync
 wx.setStorageSync = () => { throw new Error('storage full') }
 assert.equal(storage.ensureStarterReward(save), save)
 wx.setStorageSync = write
 assert.equal(storage.ensureStarterReward(save).coins, 1125)
})

const context = buildKitchen(THREE)
const page = Object.assign(Object.create(pageConfig), context)
page.data = { phase: 'fill2Pipe' }
page.setData = patch => Object.assign(page.data, patch)
page.camera.rotation.order = 'YXZ'
page.cameraHome = page.camera.position.clone()
page.baseYaw = page.camera.rotation.y
page.basePitch = page.camera.rotation.x
page.bagHome = page.bag.position.clone()
page.bagHomeRot = page.bag.rotation.clone()
page.sliceAnims = []
check('第二层盖片的每一帧对焦在蛋糕最终中心', () => {
 page.scene.attach(page.slices[1])
 page.slices[1].position.set(-.34, .925, .3)
 page.cake.attach(page.slices[1])
 const start = 1000
 const target = new THREE.Vector3(0, page.SLICE_H * 1.5, 0)
 page.sliceAnims.push({ mesh: page.slices[1], start, from: page.slices[1].position.clone(), target })
 const expected = page.cake.localToWorld(new THREE.Vector3(0, page.SLICE_H * 2 + .004, 0))
 for (const ms of [0, 40, 160, 320, 540]) {
  page.advanceLayers(start + ms)
  const focus = page.workView().target
  assert.ok(focus.distanceTo(expected) < 1e-6)
  page.frameWork(false)
  const projected = expected.clone().project(page.camera)
  assert.ok(Math.abs(projected.x) < 1e-6 && Math.abs(projected.y) < 1e-6)
 }
 assert.equal(page.sliceAnims.length, 0)
 assert.ok(page.slices[1].position.distanceTo(target) < 1e-8)
})
check('挤压改变袋身轮廓，金属花嘴保持位置', () => {
 const cloth = page.bag.getObjectByName('bag-cloth')
 const original = cloth.geometry.attributes.position.array.slice()
 const nozzle = page.nozzle.position.clone()
 setBagPressure(page.bag, 1)
 const squeezed = cloth.geometry.attributes.position.array
 let changed = 0
 for (let i = 0; i < squeezed.length; i++) if (Math.abs(squeezed[i] - original[i]) > .002) changed++
 assert.ok(changed > 50)
 assert.ok(page.nozzle.position.equals(nozzle))
 setBagPressure(page.bag, 0)
 assert.deepEqual(cloth.geometry.attributes.position.array, original)
})
check('草莓果肉曲面的法线向外，侧面能完整显示', () => {
 const strawberry = createFruitModel('strawberry', null, false)
 const shell = strawberry.children[0].children[0].geometry
 assert.ok(shell.attributes.normal.getX(0) > .1)
})
for (const fruit of ['strawberry', 'mango', 'blueberry', 'chocolate', 'jam']) {
 check(fruit + ' 夹心模型有体积且处于奶油夹层内', () => {
  const model = createFruitModel(fruit, null, true)
  const bounds = new THREE.Box3().setFromObject(model)
  const size = bounds.getSize(new THREE.Vector3())
  assert.ok(size.x > .006 && size.y > .003 && size.z > .006)
  assert.ok(size.y <= .0123, size.y)
  assert.ok(bounds.min.y >= -.0001, bounds.min.y)
 })
}
check('落下的水果轻触奶油，收尾后位置和缩放恢复', () => {
 const fruit = createFruitModel('mango', null, true)
 fruit.position.y = -.0012
 page.fruitDrops = []
 page.dropFruit(fruit)
 const start = page.fruitDrops[0].start
 page.advanceIngredients(start + 200)
 assert.ok(fruit.position.y > .02)
 page.advanceIngredients(start + 420)
 assert.ok(fruit.scale.y < 1)
 page.advanceIngredients(start + 480)
 assert.equal(fruit.position.y, -.0012)
 assert.ok(fruit.scale.equals(new THREE.Vector3(1, 1, 1)))
 assert.equal(page.fruitDrops.length, 0)
})
for (const item of CATALOG.filter(item => item.cat === 'deco')) {
 check(item.name + ' 可创建完整糖偶或插牌模型', () => {
  const model = createDecorationModel(item.key)
  assert.ok(model.children.length > 0)
  const box = new THREE.Box3().setFromObject(model)
  const size = box.getSize(new THREE.Vector3())
  assert.ok(size.y > .005 && size.y < .10)
  assert.ok(size.x < .10 && size.z < .10)
 })
}
check('三幅挂画都处于空白墙面，互不重叠并避开原料架', () => {
 const group = new THREE.Group()
 applyDecor(THREE, group, { wallArt: true, catCloseArt: true, catLoungeArt: true })
 for (const key of ['wallArt', 'catCloseArt', 'catLoungeArt']) {
  const rect = group.getObjectByName(key).userData.wallBounds
  assert.ok(rect.bottom > .94)
  assert.ok(rect.top < 1.55)
  if (key !== 'wallArt') assert.ok(rect.right < -.65 || rect.left > .65)
  else assert.ok(rect.top < 1.30)
 }
 const a = group.getObjectByName('catCloseArt').userData.wallBounds
 const b = group.getObjectByName('catLoungeArt').userData.wallBounds
 assert.ok(a.right < b.left)
})
check('商城所有商品的图片存在且没有大图混入主包', () => {
 for (const item of CATALOG) {
  const file = path.join(__dirname, '../miniprogram', item.image)
  assert.ok(fs.existsSync(file), item.image)
  assert.ok(fs.statSync(file).size < 80000, item.image)
 }
})
check('出品写入失败允许重试，不发半笔奖励', () => {
 const p = Object.create(pageConfig)
 p.data = { phase: 'write', wishApplying: false, recipe: [{ poured: 1, target: 1 }],
  order: { fruit: 'plain', fruitName: '原味奶油', cream: 'white', creamName: '原味白', wish: '生日快乐', rosettes: 2 } }
 p.setData = patch => Object.assign(p.data, patch)
 app.globalData.save = { ...storage.DEFAULT_SAVE, coins: 0, unlocked: [] }
 const write = wx.setStorageSync
 wx.setStorageSync = () => { throw new Error('full') }
 p.onProduce()
 assert.equal(p.settled, undefined)
 assert.equal(app.globalData.save.coins, 0)
 wx.setStorageSync = write
 p.onProduce()
 assert.equal(p.data.starterBonus, 1000)
 assert.ok(app.globalData.save.coins >= 1000)
 const coins = app.globalData.save.coins
 p.onProduce()
 assert.equal(app.globalData.save.coins, coins)
})
console.log('通过 ' + passed + ' 项，失败 0 项')
