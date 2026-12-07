// N8 专项：试摆「试夹心」画面与实机蛋糕形态一致。
// 现状问题：试夹心只显示一片裸胚 + 一层夹心，实机是三层胚 + 两层夹心 + 外层抹面。
// 目标：试夹心对齐实机 fill2Fruit 阶段（两层胚 + 两层夹心，最上层胚片未盖，外层隐藏）。
// 运行：node --test --test-reporter=tap build/verify-n8-trial-filling.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')
const { cakeGeometry, cakeSliceGeometry } = require('../miniprogram/pages/kitchen/core/cake-geometry.js')

let pageConfig
global.Page = config => { pageConfig = config }
require('../miniprogram/pages/kitchen/preview.js')

function makePage(layer) {
  const ctx = buildKitchen(THREE)
  ctx.sponge.geometry.dispose()
  ctx.sponge.geometry = cakeGeometry(THREE, .14, true)
  ctx.remainder.geometry.dispose()
  ctx.remainder.geometry = cakeSliceGeometry(THREE, ctx.SLICE_H * 2)
  ctx.slices.forEach((slice, index) => {
    slice.geometry.dispose()
    slice.geometry = cakeSliceGeometry(THREE, ctx.SLICE_H, index === 2)
  })
  ctx.cake.visible = true
  const page = Object.assign(Object.create(pageConfig), {
    context: ctx,
    data: { ...pageConfig.data, layer, environment: false, selected: { key: 'cookie', cat: 'filling' } },
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() }
  })
  page.configureCake()
  return page
}

const visibleSlices = page => page.context.slices.filter(s => s.visible).length
const visibleFillings = page => page.context.fillings.filter(f => f.smooth.visible).length

test('试夹心显示两层胚而非一片', () => {
  const page = makePage(true)
  assert.equal(visibleSlices(page), 2, '应显示底层与中层两片胚')
  assert.equal(page.context.slices[0].visible, true)
  assert.equal(page.context.slices[1].visible, true)
  assert.equal(page.context.slices[2].visible, false, '最上层胚片尚未盖上')
})

test('试夹心显示两层夹心', () => {
  const page = makePage(true)
  assert.equal(visibleFillings(page), 2, '两层夹心的光滑奶油面都应可见')
})

test('试夹心隐藏外层抹面', () => {
  const page = makePage(true)
  const { outer } = page.context
  assert.equal(outer.top.smooth.visible, false)
  assert.equal(outer.side.smooth.visible, false)
  assert.equal(outer.lip.visible, false)
})

test('放置表面是第二层夹心', () => {
  const page = makePage(true)
  assert.equal(page.surface, page.context.fillings[1].smooth)
})

test('放置高度与实机第二层夹心面一致', () => {
  const page = makePage(true)
  const ctx = page.context
  const expected = ctx.slices[1].position.y + ctx.fillings[1].smooth.position.y
  assert.ok(Math.abs(page.surfaceHeight - expected) < 1e-9,
    `surfaceHeight ${page.surfaceHeight} 应等于第二层夹心面 ${expected}`)
  assert.ok(Math.abs(page.surfaceHeight - (ctx.SLICE_H * 2 + .004)) < 1e-9)
})

test('夹心厚度与厨房 fitLayer 一致', () => {
  const page = makePage(true)
  const ctx = page.context
  const pos = ctx.slices[1].geometry.attributes.position
  let lowest = Infinity
  for (let i = 0; i < pos.count; i++) lowest = Math.min(lowest, pos.getY(i))
  assert.ok(Math.abs(lowest - (-ctx.SLICE_H / 2 + .014)) < 1e-9,
    `中层胚片底面应下移 0.014 让出夹心厚度，实际 ${lowest}`)
  assert.equal(ctx.fillings[0].seam.visible, true, '第一层接缝应可见')
  assert.equal(ctx.fillings[1].seam.visible, false, '第二层接缝在盖第三片前不显示')
})

test('完整蛋糕模式形态不变', () => {
  const page = makePage(false)
  const ctx = page.context
  assert.equal(visibleSlices(page), 3, '完整模式应显示三层胚')
  assert.equal(visibleFillings(page), 0, '完整模式夹心被外层盖住')
  assert.equal(ctx.outer.top.smooth.visible, true)
  assert.equal(ctx.outer.side.smooth.visible, true)
  assert.equal(ctx.outer.lip.visible, true)
  assert.equal(page.surface, ctx.outer.top.smooth)
  assert.equal(page.surfaceHeight, .143)
})

test('完整模式会把夹心厚度还原', () => {
  const page = makePage(true)
  page.data.layer = false
  page.configureCake()
  const ctx = page.context
  const pos = ctx.slices[1].geometry.attributes.position
  let lowest = Infinity
  for (let i = 0; i < pos.count; i++) lowest = Math.min(lowest, pos.getY(i))
  assert.ok(Math.abs(lowest - (-ctx.SLICE_H / 2)) < 1e-9, '切回完整模式应还原胚片底面')
  assert.equal(ctx.fillings[0].seam.visible, false)
})

test('两种模式来回切换结果稳定', () => {
  const page = makePage(false)
  for (let i = 0; i < 4; i++) {
    page.data.layer = true; page.configureCake()
    assert.equal(visibleSlices(page), 2)
    assert.equal(visibleFillings(page), 2)
    page.data.layer = false; page.configureCake()
    assert.equal(visibleSlices(page), 3)
    assert.equal(visibleFillings(page), 0)
  }
})

test('环境模式下不进入试夹心', () => {
  const page = makePage(true)
  page.data.environment = true
  page.configureCake()
  assert.equal(visibleSlices(page), 3, '环境模式应保持完整蛋糕')
  assert.equal(page.surfaceHeight, .143)
})

test('试摆不改存档', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../miniprogram/pages/kitchen/preview.js'), 'utf8')
  assert.doesNotMatch(source, /setStorageSync|setStorage\(/, '试摆页不应写存档')
  assert.doesNotMatch(source, /cake_studio_checkpoint/, '试摆页不应读写断点')
})

test('试夹心层数与实机 fill2Fruit 阶段一致', () => {
  // 实机 fill2Fruit：slices[0]、slices[1] 已叠好，slices[2] 停在一旁，
  // fillings[0] 与 fillings[1] 的光滑奶油面可见，外层尚未开始。
  const page = makePage(true)
  const ctx = page.context
  assert.equal(ctx.slices[0].visible && ctx.slices[1].visible, true)
  assert.equal(ctx.slices[2].visible, false)
  assert.equal(ctx.fillings[0].smooth.visible && ctx.fillings[1].smooth.visible, true)
  assert.equal(ctx.outer.top.smooth.visible || ctx.outer.side.smooth.visible, false)
})
