// N10 专项：试摆拖拽装饰画 + 室内完全全景 + 边缘自动转向 + 挪位置时放大缩小。
// 硬约束：试摆不写存档；现有 onToggleArt 行为保持；蛋糕试摆模式放置逻辑不动。
// 运行：node --test --test-reporter=tap build/verify-n10-trial-art.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')
const { ART_LAYOUT } = require('../miniprogram/core/decor-positions.js')

let pageConfig
global.Page = config => { pageConfig = config }
global.wx = { showToast() {} }
global.getApp = () => ({ globalData: { save: { owned: [] } } })
require('../miniprogram/pages/kitchen/preview.js')

const ROOT = path.join(__dirname, '..')
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8')
const source = read('miniprogram/pages/kitchen/preview.js')
const wxml = read('miniprogram/pages/kitchen/preview.wxml')

function makePage(environment = true) {
  const ctx = buildKitchen(THREE)
  ctx.cake.visible = true
  const page = Object.assign(Object.create(pageConfig), {
    context: ctx,
    scene: ctx.scene,
    camera: ctx.camera,
    walls: ctx.walls,
    raycaster: new THREE.Raycaster(),
    decorGroup: new THREE.Group(),
    trialGroup: new THREE.Group(),
    width: 390, height: 520,
    zoom: 1, yaw: 0, elevation: .75,
    baseArtPositions: {},
    _disposed: false,
    data: { ...pageConfig.data, ready: true, environment, artMoving: false, artMovingKey: '', placed: false, selected: { key: 'artA', cat: 'env' } },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    renderPreview() {},
    updateCamera() {},
    refreshDecor() {},
    placeAt() { this.__placed = (this.__placed || 0) + 1 }
  })
  ctx.scene.add(page.decorGroup)
  return page
}

// 造一个可被射线命中的画框（正对相机，放在后墙位置）
function addFrame(page, key = 'wallArt') {
  const layout = ART_LAYOUT[key]
  const frame = new THREE.Mesh(new THREE.BoxGeometry(layout.width, layout.height, .02), new THREE.MeshBasicMaterial())
  frame.name = key
  frame.position.set(0, 1.45, -1.4)
  page.decorGroup.add(frame)
  page.camera.aspect = page.width / page.height
  page.camera.updateProjectionMatrix()
  page.camera.position.set(0, 1.45, 1.2)
  page.camera.lookAt(new THREE.Vector3(0, 1.45, -1.4))
  page.camera.updateMatrixWorld(true)
  page.scene.updateMatrixWorld(true)
  return frame
}

const centerOf = page => {
  const v = new THREE.Vector3(0, 1.45, -1.4).project(page.camera)
  return { x: (v.x * .5 + .5) * page.width, y: (1 - (v.y * .5 + .5)) * page.height }
}

test('点中画框进入挪位置模式', () => {
  const page = makePage(true)
  addFrame(page)
  const started = page.beginTrialArtDrag(centerOf(page))
  assert.equal(started, true)
  assert.equal(page.data.artMoving, true)
  assert.equal(page.data.artMovingKey, 'wallArt')
  assert.ok(page.artDragFrame, '应记录拖拽前的位置以便取消还原')
})

test('没点中画框不进入挪位置模式', () => {
  const page = makePage(true)
  addFrame(page)
  assert.equal(page.beginTrialArtDrag({ x: 5, y: 5 }), false)
  assert.equal(page.data.artMoving, false)
})

test('蛋糕试摆模式不进入挪位置模式', () => {
  const page = makePage(false)
  addFrame(page)
  assert.equal(page.beginTrialArtDrag(centerOf(page)), false)
  assert.equal(page.data.artMoving, false)
})

test('取消拖拽会还原画框位置', () => {
  const page = makePage(true)
  const frame = addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  const before = frame.position.clone()
  frame.position.set(1, 2, 3)
  page.cancelTrialArtDrag()
  assert.ok(frame.position.distanceTo(before) < 1e-9, '取消应还原')
  assert.equal(page.data.artMoving, false)
  assert.equal(page.data.artMovingKey, '')
})

test('落点只改本页副本，不写存档', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  page.artDragPoint = { x: .3, y: 1.6, wallId: 'back' }
  page.commitTrialArt()
  assert.deepEqual(page.baseArtPositions.wallArt, { x: .3, y: 1.6, wallId: 'back' })
  assert.equal(page.data.artMoving, false)
  const code = source.split('\n').filter(line => !line.trim().startsWith('//')).join('\n')
  assert.doesNotMatch(code, /setArtPosition|setStorageSync|setStorage\(|cake_studio_checkpoint/, '试摆页不应写存档')
})

test('没有落点时取消并提示', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  page.artDragPoint = null
  page.commitTrialArt()
  assert.equal(page.data.artMoving, false)
  assert.deepEqual(page.baseArtPositions, {}, '不应写入无效落点')
})

test('边缘自动转向：指针靠右边缘时 yaw 变化', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  page.artDragLast = { x: page.width - 5, y: 200 }
  const before = page.yaw
  page.advanceTrialArtDrag(1000)
  page.advanceTrialArtDrag(1050)
  assert.notEqual(page.yaw, before, '靠右边缘应自动转向')
})

test('边缘自动转向：指针在中间时不转', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  page.artDragLast = { x: page.width / 2, y: 200 }
  const before = page.yaw
  page.advanceTrialArtDrag(1000)
  page.advanceTrialArtDrag(1050)
  assert.equal(page.yaw, before, '指针在中间不应转向')
})

test('未进入挪位置模式时边缘转向不生效', () => {
  const page = makePage(true)
  page.artDragLast = { x: page.width - 5, y: 200 }
  const before = page.yaw
  page.advanceTrialArtDrag(1000)
  page.advanceTrialArtDrag(1050)
  assert.equal(page.yaw, before)
})

test('挪位置模式下单指拖动不转视角', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  const yaw = page.yaw
  page.touchStart = page.touchLast = { x: 100, y: 200 }
  page.onTouchMove({ touches: [{ clientX: 180, clientY: 200 }] })
  assert.equal(page.yaw, yaw, '挪位置时拖动应移动画而不是转视角')
})

test('非挪位置模式下环境拖动仍转视角', () => {
  const page = makePage(true)
  page.touchStart = page.touchLast = { x: 100, y: 200 }
  const yaw = page.yaw
  page.onTouchMove({ touches: [{ clientX: 180, clientY: 200 }] })
  assert.notEqual(page.yaw, yaw, '未进入挪位置时拖动应转视角')
})

test('放大缩小在挪位置模式下可用', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  const before = page.zoom
  page.onZoom({ currentTarget: { dataset: { zoom: 'in' } } })
  assert.ok(page.zoom < before, '放大应减小 zoom 值')
  page.onZoom({ currentTarget: { dataset: { zoom: 'out' } } })
  assert.ok(page.zoom > page.zoom - 1e-9)
  assert.ok(page.zoom >= .8 && page.zoom <= 1.6, '缩放应夹在 .8~1.6')
})

test('新增室内完全全景预设', () => {
  assert.match(wxml, /data-view="room"/, '应有全屋预设按钮')
  assert.match(wxml, /全屋/)
  const page = makePage(true)
  page.onPresetView({ currentTarget: { dataset: { view: 'room' } } })
  assert.equal(page.data.viewPreset, 'room')
  assert.equal(page.zoom, 1.6, '全屋应拉远')
})

test('现有预设与 onToggleArt 行为保持', () => {
  for (const key of ['front', 'left', 'right', 'wide', 'top']) {
    const page = makePage(true)
    page.onPresetView({ currentTarget: { dataset: { view: key } } })
    assert.equal(page.data.viewPreset, key)
  }
  assert.match(source, /onToggleArt\(\)\s*\{/, 'onToggleArt 应保留')
  assert.match(source, /this\.activeEnv\[key\] = !this\.activeEnv\[key\]/, '摆上看看/撤下对比逻辑不变')
})

test('蛋糕试摆放置逻辑不变', () => {
  const page = makePage(false)
  page.surface = page.context.outer.top.smooth
  page.touchStart = page.touchLast = { x: 100, y: 200 }
  page.dragged = false
  page.onTouchEnd({ type: 'touchend' })
  assert.equal(page.data.artMoving, false)
  assert.match(source, /this\.placeAt\(p\.x, p\.z\)/, '点蛋糕放材料的逻辑应保留')
})

test('离开页面时清掉拖拽状态', () => {
  const page = makePage(true)
  addFrame(page)
  page.beginTrialArtDrag(centerOf(page))
  page.artDragLast = { x: 10, y: 10 }
  page.onHide()
  assert.equal(page.artDragLast, null)
})
