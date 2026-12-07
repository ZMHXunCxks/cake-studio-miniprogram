// N4 专项：「全屋」预设机位。
// 要求：相机留在屋内（不穿墙）、转动时原地环视、现有 5 个预设行为不变、限位常量不变。
// 运行：node --test --test-reporter=tap build/verify-n4-room-view.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')

let pageConfig
global.Page = config => { pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')

// bakery-room.js 的房间范围：width 5.2、depth 4.6、height 2.85、back -1.5
const ROOM = { minX: -2.6, maxX: 2.6, minZ: -1.5, maxZ: 3.1, minY: 0, maxY: 2.85 }
const EXISTING = ['wide', 'front', 'left', 'right', 'top']

function makePage() {
  const models = buildKitchen(THREE)
  const page = Object.assign(Object.create(pageConfig), models, {
    data: { ...pageConfig.data, phase: 'pipe', viewMode: false, viewPanelOpen: false, viewPreset: '' },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    saveCheckpoint() {}
  })
  page.camera.rotation.order = 'YXZ'
  page.camera.aspect = 390 / 844
  page.camera.updateProjectionMatrix()
  return page
}

const insideRoom = (v, margin = 0.05) =>
  v.x >= ROOM.minX + margin && v.x <= ROOM.maxX - margin &&
  v.y >= ROOM.minY + margin && v.y <= ROOM.maxY - margin &&
  v.z >= ROOM.minZ + margin && v.z <= ROOM.maxZ - margin

test('room 是被接受的预设', () => {
  const page = makePage()
  page.setViewPreset('room')
  assert.equal(page.data.viewPreset, 'room')
  assert.equal(page.data.viewMode, true)
  assert.equal(page.data.viewPanelOpen, true)
})

test('全屋机位在房间内', () => {
  const page = makePage()
  page.setViewPreset('room')
  assert.ok(insideRoom(page.camera.position), `机位 ${page.camera.position.toArray()} 应在房间内`)
})

test('全屋机位比现有全景更远', () => {
  const page = makePage()
  page.setViewPreset('wide')
  const wide = page.camera.position.clone()
  page.setViewPreset('room')
  const room = page.camera.position.clone()
  assert.ok(room.y > wide.y, '全屋机位应更高')
  assert.ok(room.z > wide.z, '全屋机位应更靠前')
})

test('全屋不设 workOrbit，转动走原地环视', () => {
  const page = makePage()
  page.setViewPreset('room')
  assert.equal(page.workOrbit, null)
  assert.ok(page.viewHome, '应设置 viewHome 作为环视基点')
})

test('全屋转动后相机仍在房间内且位置不变', () => {
  const page = makePage()
  page.setViewPreset('room')
  const home = page.camera.position.clone()
  for (const [dx, dy] of [[120, 0], [-240, 0], [0, 80], [0, -160], [300, 120]]) {
    page.dragCamera(dx, dy)
    assert.ok(insideRoom(page.camera.position), `拖动 ${dx},${dy} 后机位 ${page.camera.position.toArray()} 应在房间内`)
    assert.ok(page.camera.position.distanceTo(home) < 1e-9, '原地环视不应移动机位')
  }
})

test('全屋转动能覆盖四个水平方向', () => {
  const page = makePage()
  page.setViewPreset('room')
  const seen = new Set()
  for (let i = 0; i < 40; i++) {
    page.dragCamera(60, 0)
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(page.camera.quaternion)
    const angle = Math.atan2(forward.x, forward.z)
    seen.add(Math.round(angle / (Math.PI / 2)))
  }
  assert.ok(seen.size >= 4, `水平转动应覆盖四个象限，实际 ${[...seen]}`)
})

test('全屋俯仰受 PITCH_MIN / PITCH_MAX 限制', () => {
  const page = makePage()
  page.setViewPreset('room')
  page.dragCamera(0, 4000)
  assert.ok(page.pitch <= .60 + 1e-9, `俯仰 ${page.pitch} 不应超过 PITCH_MAX`)
  page.dragCamera(0, -8000)
  assert.ok(page.pitch >= -.86 - 1e-9, `俯仰 ${page.pitch} 不应低于 PITCH_MIN`)
})

test('现有 5 个预设行为不变', () => {
  const page = makePage()
  for (const preset of EXISTING) {
    page.setViewPreset(preset)
    assert.equal(page.data.viewPreset, preset)
    assert.ok(page.workOrbit, `${preset} 应继续使用环绕目标点`)
    assert.ok(page.camera.position.length() > 0)
  }
})

test('未知预设被拒绝', () => {
  const page = makePage()
  const before = page.camera.position.clone()
  page.setViewPreset('nope')
  assert.equal(page.data.viewPreset, '')
  assert.ok(page.camera.position.distanceTo(before) < 1e-9)
})

test('限位常量未被改动', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../miniprogram/pages/kitchen/kitchen.js'), 'utf8')
  assert.match(source, /const PITCH_MIN = -\.86/)
  assert.match(source, /const PITCH_MAX = \.60/)
})
