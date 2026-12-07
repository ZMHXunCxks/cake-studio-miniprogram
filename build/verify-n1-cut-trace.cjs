const assert = require('node:assert/strict')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { cakeGeometry, cakeSliceGeometry } = require('../miniprogram/pages/kitchen/core/cake-geometry.js')
const { buildKitchen, COUNTER_TOP } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')

let pageConfig
global.Page = config => { pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')

const close = (actual, expected, tolerance = 1e-5) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} within ${tolerance} of ${expected}`)
}

async function makePage(count = 0, loadedAssets = true) {
  const models = buildKitchen(THREE)
  if (loadedAssets) {
    models.sponge.geometry.dispose()
    models.sponge.geometry = cakeGeometry(THREE, .14, true)
    models.remainder.geometry.dispose()
    models.remainder.geometry = cakeSliceGeometry(THREE, models.SLICE_H * 2)
    models.slices.forEach((slice, index) => {
      slice.geometry.dispose()
      slice.geometry = cakeSliceGeometry(THREE, models.SLICE_H, index === 2)
    })
  }
  const page = Object.assign(Object.create(pageConfig), models, {
    data: { ...pageConfig.data, phase: 'slice', sliceCount: 0, cutting: false },
    workRevision: 1,
    assemblyInit: Promise.resolve(),
    checkpoint: { phase: 'slice', sliceCount: count },
    serratedHome: models.serrated.position.clone(),
    serratedHomeRot: models.serrated.rotation.clone(),
    spatulaHome: models.spatula.position.clone(),
    spatulaHomeRot: models.spatula.rotation.clone(),
    bagHome: models.bag.position.clone(),
    bagHomeRot: models.bag.rotation.clone(),
    cameraHome: models.camera.position.clone(),
    ingredientHomes: Object.fromEntries(Object.entries(models.ingredients.items)
      .map(([key, object]) => [key, object.position.clone()])),
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    advancePhase(patch) { this.setData(patch) },
    beginPipeStage(phase) { assert.equal(phase, 'fill1Pipe') },
    saveCheckpoint() {}
  })
  models.turntable.rotation.y = .73
  await page.restoreCheckpoint()
  return page
}

function traceOf(page) {
  return page.cake.getObjectByName('cake-cut-trace')
}

function traceBounds(trace) {
  trace.updateWorldMatrix(true, false)
  const { drawRange, attributes, index } = trace.geometry
  assert.ok(Number.isFinite(drawRange.count) && drawRange.count >= 3, 'only the swept portion is drawn')
  const box = new THREE.Box3()
  const point = new THREE.Vector3()
  for (let i = drawRange.start; i < drawRange.start + drawRange.count; i++) {
    point.fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(trace.matrixWorld)
    box.expandByPoint(point)
  }
  return box
}

for (const count of [0, 1]) {
  test(`刀 ${count + 1} 的切痕按实际刀位增长，完成后仍按原位置分块`, async () => {
    const page = await makePage(count)
    await page.onSliceTap()
    const { start, cutY } = page.cutMotion
    page.advanceCut(start + 649)
    assert.ok(!traceOf(page)?.visible, '落刀前不显示切痕')
    let previousCount = 0
    let previousWidth = 0
    let geometry
    let material
    for (const [ms, knifeX] of [[1000, -.116875], [1490, .05032], [2050, .17]]) {
      page.advanceCut(start + ms)
      close(page.serrated.position.x, knifeX)
      const trace = traceOf(page)
      assert.ok(trace?.visible, `${ms}ms 没有显示切痕`)
      assert.equal(trace.parent, page.cake)
      const bounds = traceBounds(trace)
      if (ms < 2050) {
        close(bounds.max.x, knifeX, .005)
        close(page.serrated.position.y, cutY)
        close((bounds.max.y + bounds.min.y) / 2, cutY, .001)
      } else {
        assert.ok(bounds.max.x > .145, '完整刀程抵达右边缘')
      }
      const width = bounds.max.y - bounds.min.y
      assert.ok(trace.geometry.drawRange.count > previousCount, '三次采样中的切痕长度依次增长')
      assert.ok(width > previousWidth, '三次采样中的切痕宽度依次增大')
      previousCount = trace.geometry.drawRange.count
      previousWidth = width
      geometry ||= trace.geometry
      material ||= trace.material
      assert.equal(trace.geometry, geometry)
      assert.equal(trace.material, material)
      assert.equal(page.data.sliceCount, count)
    }
    page.advanceCut(start + 2399)
    assert.ok(traceOf(page).visible, '移片前保留完整切痕')
    page.advanceCut(start + 2400)
    assert.ok(!traceOf(page).visible, '移片时隐藏切痕')
    page.advanceCut(start + 3399)
    assert.equal(page.data.sliceCount, count)
    page.advanceCut(start + 3400)
    assert.equal(page.cutMotion, null)
    assert.ok(!traceOf(page).visible, '移片完成后切痕保持隐藏')
    assert.equal(page.data.cutting, false)
    assert.equal(page.data.sliceCount, count + 1)
    assert.equal(page.data.phase, count === 0 ? 'slice' : 'fill1Pipe')
    const parked = page.slices[2 - count]
    assert.equal(parked.parent, page.scene)
    close(parked.position.x, count === 0 ? .34 : -.34)
    close(parked.position.y, COUNTER_TOP + page.SLICE_H / 2 + .001)
    close(parked.position.z, .30)
  })
}

test('可见切痕位于两类蛋糕表面外，并随转盘变换', async () => {
  for (const loadedAssets of [false, true]) {
    const page = await makePage(0, loadedAssets)
    await page.onSliceTap()
    page.advanceCut(page.cutMotion.start + 1490)
    const trace = traceOf(page)
    assert.ok(trace?.visible, '切痕应当已显示')
    const center = page.cake.getWorldPosition(new THREE.Vector3())
    const origin = new THREE.Vector3(center.x, page.cutMotion.cutY, center.z + .4)
    page.scene.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, 0, -1))
    const spongeHit = ray.intersectObject(page.sponge)[0]
    const traceHit = ray.intersectObject(trace)[0]
    assert.ok(spongeHit && traceHit, '可从正面检测到切痕与蛋糕表面')
    assert.ok(traceHit.distance < spongeHit.distance, '切痕在模型表面之前绘制')
    assert.ok(spongeHit.distance - traceHit.distance < .003, '切痕紧贴表面')
    const before = trace.localToWorld(new THREE.Vector3(.06, 0, 0))
    page.turntable.rotation.y += .4
    assert.ok(trace.localToWorld(new THREE.Vector3(.06, 0, 0)).distanceTo(before) > .01)
  }
})

test('重做后两刀切到 100% 时，相机能看到比 60% 更多的刀痕', async context => {
  const counts = []
  for (const scale of [1, .76]) {
    for (const count of [0, 1]) {
      const page = await makePage(count)
      // onRestart flattens the lower edge of each upper slice through fitLayer.
      page.fitLayer(1, false)
      page.fitLayer(2, false)
      page.cake.scale.y = scale
      await page.onSliceTap()
      const { start } = page.cutMotion
      const camera = new THREE.Vector3(.0355, 1.5752, .887)
      const target = new THREE.Vector3()
      const direction = new THREE.Vector3()
      const ray = new THREE.Raycaster()

      function visibleSamples(ms) {
        page.advanceCut(start + ms)
        page.scene.updateMatrixWorld(true)
        const trace = traceOf(page)
        assert.ok(trace?.visible)
        assert.equal(trace.material.depthTest, true)
        const bandY = trace.getWorldPosition(new THREE.Vector3()).y
        const objects = [trace, page.sponge, page.remainder, ...page.slices]
          .filter(object => object.visible)
        let hits = 0
        // Probe the side band using the default slice camera's oblique view.
        for (let degrees = -75; degrees <= 75; degrees += 3) {
          const theta = THREE.MathUtils.degToRad(degrees)
          for (const deltaY of [-.0012, 0, .0012]) {
            target.set(.152 * Math.sin(theta), bandY + deltaY, .152 * Math.cos(theta))
            ray.set(camera, direction.subVectors(target, camera).normalize())
            if (ray.intersectObjects(objects, false)[0]?.object === trace) hits++
          }
        }
        return hits
      }

      counts.push({ scale, cut: count + 1, partial: visibleSamples(1490), complete: visibleSamples(2050) })
    }
  }
  context.diagnostic(JSON.stringify(counts))
  assert.ok(counts.every(({ partial, complete }) => partial > 0 && complete > partial),
    JSON.stringify(counts))
})

test('取消两刀或中途隐藏页面时清理切痕，再切复用同一套渲染资源', async () => {
  for (const count of [0, 1]) {
    const page = await makePage(count)
    await page.onSliceTap()
    page.advanceCut(page.cutMotion.start + 2475)
    page.cancelCut()
    assert.equal(page.cutMotion, null)
    assert.equal(page.slices[2 - count].parent, page.cake)
    const center = page.slices[2 - count].position
    close(center.y, page.SLICE_H * (2 - count + .5))
    assert.equal(page.data.sliceCount, count)
    assert.equal(page.sponge.visible, count === 0)
    assert.equal(page.remainder.visible, count === 1)
    await page.onSliceTap()
    page.advanceCut(page.cutMotion.start + 1000)
    const trace = traceOf(page)
    assert.ok(trace?.visible, '重新切片应出现新切痕')
    const { geometry, material } = trace
    page.onTouchEnd = () => {}
    page.onHide()
    assert.ok(!trace.visible)
    assert.equal(trace.geometry.drawRange.count, 0)
    assert.equal(page.cutMotion, null)
    assert.equal(page.data.cutting, false)
    await page.onSliceTap()
    page.advanceCut(page.cutMotion.start + 1000)
    assert.equal(traceOf(page), trace)
    assert.equal(trace.geometry, geometry)
    assert.equal(trace.material, material)
    assert.ok(trace.visible)
    page.cancelCut()
  }
})

test('进度 0 和 1 的旧存档只恢复分块，取消准备中的请求没有残留切痕', async () => {
  for (const count of [0, 1]) {
    const page = await makePage(count)
    assert.equal(page.data.sliceCount, count)
    assert.equal(page.sponge.visible, count === 0)
    assert.equal(page.remainder.visible, count === 1)
    assert.equal(page.slices[2].visible, count === 1)
    assert.ok(!traceOf(page)?.visible)
    let finishSetup
    page.assemblyInit = new Promise(resolve => { finishSetup = resolve })
    const pending = page.onSliceTap()
    page.cancelCut()
    finishSetup()
    await pending
    assert.equal(page.cutMotion, null)
    assert.equal(page.data.cutting, false)
    assert.ok(!traceOf(page)?.visible)
  }
})

test('重做隐藏切痕，退出时释放切痕的几何体和材质', async () => {
  const page = await makePage()
  await page.onSliceTap()
  page.advanceCut(page.cutMotion.start + 1490)
  const trace = traceOf(page)
  assert.ok(trace?.visible, '重做前切痕已产生')
  let geometryDisposed = 0
  let materialDisposed = 0
  trace.geometry.addEventListener('dispose', () => { geometryDisposed++ })
  trace.material.addEventListener('dispose', () => { materialDisposed++ })
  page.syncWeighPanel = () => {}
  page.onRestart()
  assert.ok(!trace.visible)
  assert.equal(page.data.sliceCount, 0)
  assert.equal(page.cutMotion, null)
  page.onUnload()
  assert.equal(geometryDisposed, 1)
  assert.equal(materialDisposed, 1)
})
