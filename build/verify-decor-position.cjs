const assert = require('node:assert/strict')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { ART_LAYOUT, resolveArtPosition, normalizeArtPositions, canPlaceArt } = require('../miniprogram/core/decor-positions.js')
const { artFrame, decorView, applyDecor } = require('../miniprogram/pages/kitchen/core/scene-decor.js')
const storage = require('../miniprogram/core/storage.js')

let checks = 0
const check = (name, fn) => { fn(); checks++; console.log('PASS', name) }
const key = 'wallArt'
const owned = ['wallArt', 'catPhoto1Art']
const oldSave = { ...storage.DEFAULT_SAVE, owned, envOn: { wallArt: true, catPhoto1Art: true } }

check('六幅挂画保留原默认位置', () => {
  assert.equal(Object.keys(ART_LAYOUT).length, 6)
  assert.deepEqual(resolveArtPosition(key, {}), { x: 0, y: 1.12 })
})
check('损坏的旧存档位置不影响默认位置', () => {
  assert.deepEqual(normalizeArtPositions({ wallArt: { x: Infinity, y: 1.2 }, random: { x: 0, y: 1 } }), {})
  assert.deepEqual(resolveArtPosition(key, { wallArt: { x: 5, y: 1.2 } }), { x: 0, y: 1.12 })
})
check('画框必须完整留在扩大后的墙面可用范围', () => {
  assert.equal(canPlaceArt(key, 0.45, 1.35, {}, [key]), true)
  assert.equal(canPlaceArt(key, 2.2, 1.35, {}, [key]), false)
  assert.equal(canPlaceArt(key, 0, 0.1, {}, [key]), false)
})
check('不允许和另一幅已购画重叠', () => {
  assert.equal(canPlaceArt(key, -.65, 1.15, {}, owned), false)
  assert.equal(canPlaceArt(key, .45, 1.35, {}, owned), true)
})

let saved = null, fail = false
global.wx = { setStorageSync: (_key, value) => { if (fail) throw new Error('storage full'); saved = JSON.parse(value) } }
check('已购挂画保存位置，旧字段与开关不变', () => {
  const result = storage.setArtPosition(oldSave, key, .45, 1.35)
  assert.deepEqual(result.save.artPositions[key], { x: .45, y: 1.35 })
  assert.deepEqual(saved.envOn, oldSave.envOn)
  assert.deepEqual(saved.owned, oldSave.owned)
  assert.equal(storage.toggleEnvironment(result.save, key).artPositions[key].x, .45)
})
check('未购买、重叠和写盘失败均不改变存档', () => {
  assert.ok(storage.setArtPosition(oldSave, 'catPhoto3Art', 0, 1.53).error)
  assert.ok(storage.setArtPosition(oldSave, key, -.65, 1.15).error)
  fail = true
  assert.ok(storage.setArtPosition(oldSave, key, .45, 1.35).error)
  fail = false
  assert.deepEqual(oldSave.artPositions, {})
})
check('新买挂画遇到已占默认位置时自动选空位', () => {
  const snapshot = { ...oldSave, coins: 1000, artPositions: { wallArt: { x: .65, y: 1.15 } } }
  const result = storage.purchase(snapshot, 'catPhoto2Art')
  assert.ok(result.save)
  const point = resolveArtPosition('catPhoto2Art', result.save.artPositions)
  assert.equal(canPlaceArt('catPhoto2Art', point.x, point.y, result.save.artPositions, result.save.owned), true)
  assert.notDeepEqual(point, { x: .65, y: 1.15 })
})
check('厨房实物与试摆镜头读取同一保存位置', () => {
  const positions = { wallArt: { x: .45, y: 1.35 } }
  const frame = artFrame(THREE, key, null, null, positions)
  assert.equal(frame.position.x, .45 * 1.18)
  assert.equal(frame.position.y, 1.35)
  assert.equal(decorView(THREE, key, positions).target.x, .45 * 1.18)
  const group = new THREE.Group()
  applyDecor(THREE, group, { wallArt: true }, {}, null, positions)
  assert.equal(group.getObjectByName(key).position.x, .45 * 1.18)
})

console.log('通过', checks, '项')

let kitchen
global.Page = definition => { kitchen = definition }
require('../miniprogram/pages/kitchen/kitchen.js')
const app = { globalData: { save: { ...oldSave } } }
global.getApp = () => app
global.wx.showToast = () => {}
const wall = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.85), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
wall.position.set(0, 1.425, -1.5)
const scene = new THREE.Scene(); scene.add(wall)
const camera = new THREE.PerspectiveCamera(60, 390 / 400, .01, 10)
camera.position.set(0, 1.4, 1); camera.lookAt(0, 1.4, -1.5); camera.updateMatrixWorld()
const page = Object.create(kitchen)
page.data = { phase: 'weigh', ready: true, decorPanelOpen: true, decorPlacementKey: '', environmentOptions: [{ key, on: true, movable: true }] }
page.setData = values => Object.assign(page.data, values)
page.scene = scene; page.walls = [wall]; page.camera = camera; page.raycaster = new THREE.Raycaster()
page.width = 390; page.height = 400; page.cameraPhase = 'weigh'
page.frameWork = () => {}; page.refreshDecor = () => {}; page.dragCamera = () => {}
const point = new THREE.Vector3(.45 * 1.18, 1.35, -1.5).project(camera)
const tap = { x: (point.x + 1) * 195, y: (1 - point.y) * 200 }
check('厨房选择挂画后点墙保存位置', () => {
  page.onSelectDecorPosition({ currentTarget: { dataset: { key } } })
  assert.equal(page.data.decorPlacementKey, key)
  page.onTouchStart({ touches: [tap] })
  page.onTouchEnd({ type: 'touchend' })
  assert.ok(Math.abs(app.globalData.save.artPositions[key].x - .45) < .01)
  assert.equal(page.data.decorPlacementKey, '')
})
check('拖动画框松手后保存，取消触摸不保存', () => {
  const before = JSON.stringify(app.globalData.save.artPositions)
  page.onSelectDecorPosition({ currentTarget: { dataset: { key } } })
  page.onTouchStart({ touches: [tap] })
  page.onTouchMove({ touches: [{ x: tap.x + 40, y: tap.y }] })
  assert.equal(JSON.stringify(app.globalData.save.artPositions), before)
  page.onTouchEnd({ type: 'touchend' })
  assert.notEqual(JSON.stringify(app.globalData.save.artPositions), before)
  const moved = JSON.stringify(app.globalData.save.artPositions)
  page.onSelectDecorPosition({ currentTarget: { dataset: { key } } })
  page.onTouchStart({ touches: [tap] })
  page.onTouchEnd({ type: 'touchcancel' })
  assert.equal(JSON.stringify(app.globalData.save.artPositions), moved)
})
console.log('全部通过', checks, '项')
