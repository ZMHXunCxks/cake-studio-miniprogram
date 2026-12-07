// N6 专项：完成弹窗与欣赏模式的状态机。
// 要求：进入 result 自动弹窗；关闭后进欣赏模式（隐藏操作面板）；可重新打开；
// 离开 result（再接一单 / 重做）时状态归零；不改评分与金币逻辑。
// 运行：node --test --test-reporter=tap build/verify-n6-result-modal.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

let pageConfig
global.Page = config => { pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')

const ROOT = path.join(__dirname, '..')
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8')

function makePage(overrides = {}) {
  const page = Object.assign(Object.create(pageConfig), {
    data: { ...pageConfig.data, phase: 'result', ...overrides },
    _disposed: false,
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    advancePhase(patch) { this.setData(patch) },
    saveCheckpoint() {}
  })
  return page
}

// 用可控队列替换全局定时器，便于断言关闭动画时长与重复点击
function withFakeTimers(page, fn) {
  const realSet = global.setTimeout
  const realClear = global.clearTimeout
  const queue = []
  global.setTimeout = cb => { queue.push(cb); return queue.length }
  global.clearTimeout = () => {}
  const flush = () => { while (queue.length) queue.shift()() }
  try { return fn(flush, queue) } finally { global.setTimeout = realSet; global.clearTimeout = realClear }
}

test('初始状态弹窗关闭且不在欣赏模式', () => {
  const page = makePage()
  assert.equal(page.data.resultModalOpen, false)
  assert.equal(page.data.admireMode, false)
  assert.equal(page.data.resultModalLeaving, false)
})

test('关闭弹窗进入欣赏模式', () => {
  const page = makePage({ resultModalOpen: true })
  withFakeTimers(page, (flush) => {
    page.onCloseResultModal()
    assert.equal(page.data.resultModalLeaving, true, '应先播放关闭动画')
    assert.equal(page.data.resultModalOpen, true, '动画期间弹窗仍在')
    flush()
  })
  assert.equal(page.data.resultModalOpen, false)
  assert.equal(page.data.admireMode, true)
  assert.equal(page.data.resultModalLeaving, false)
})

test('关闭动画期间重复点击不重复触发', () => {
  const page = makePage({ resultModalOpen: true })
  withFakeTimers(page, (flush, queue) => {
    page.onCloseResultModal()
    page.onCloseResultModal()
    assert.equal(queue.length, 1, '只应有一个关闭定时器')
  })
})

test('弹窗未开时关闭是空操作', () => {
  const page = makePage({ resultModalOpen: false })
  page.onCloseResultModal()
  assert.equal(page.data.admireMode, false)
  assert.equal(page.data.resultModalLeaving, false)
})

test('欣赏模式可重新打开弹窗', () => {
  const page = makePage({ admireMode: true })
  page.onReopenResult()
  assert.equal(page.data.resultModalOpen, true)
  assert.equal(page.data.admireMode, false)
  assert.equal(page.data.resultModalLeaving, false)
})

test('非 result 阶段不能重新打开', () => {
  const page = makePage({ phase: 'pipe', admireMode: true })
  page.onReopenResult()
  assert.equal(page.data.resultModalOpen, false)
})

test('关闭动画期间离开 result 不进入欣赏模式', () => {
  const page = makePage({ resultModalOpen: true })
  withFakeTimers(page, (flush) => {
    page.onCloseResultModal()
    page.data.phase = 'weigh'
    flush()
  })
  assert.equal(page.data.admireMode, false, '已离开 result 不应进入欣赏模式')
})

test('重做本单会清空弹窗与欣赏模式', () => {
  const source = read('miniprogram/pages/kitchen/kitchen.js')
  const restart = source.slice(source.indexOf('onRestart()'), source.indexOf('onRestart()') + 6000)
  assert.match(restart, /resultModalOpen:\s*false/, '重做应关闭弹窗')
  assert.match(restart, /resultModalLeaving:\s*false/, '重做应清除关闭动画标记')
  assert.match(restart, /admireMode:\s*false/, '重做应退出欣赏模式')
  assert.match(restart, /clearTimeout\(this\.resultModalTimer\)/, '重做应清掉关闭动画定时器')
})

test('再接一单会清空弹窗与欣赏模式', () => {
  const source = read('miniprogram/pages/kitchen/finishing.js')
  const next = source.slice(source.indexOf('onNextOrder()'))
  assert.match(next, /resultModalOpen:\s*false/)
  assert.match(next, /admireMode:\s*false/)
})

test('出品时自动打开弹窗且不改动评分与金币字段', () => {
  const source = read('miniprogram/pages/kitchen/finishing.js')
  const produce = source.slice(source.indexOf('onProduce()'), source.indexOf('onCloseResultModal'))
  assert.match(produce, /resultModalOpen:\s*true/, '进入 result 时应打开弹窗')
  assert.match(produce, /score,/, '仍写入 score')
  assert.match(produce, /stars,/, '仍写入 stars')
  assert.match(produce, /coinsEarned:\s*coins/, '仍写入 coinsEarned')
})

test('弹窗结构与规范一致', () => {
  const wxml = read('miniprogram/pages/kitchen/kitchen.wxml')
  assert.match(wxml, /恭喜你！/, '应含标题')
  assert.match(wxml, /成功做好蛋糕/, '应含副标题')
  assert.match(wxml, /result-close/, '应有关闭按钮')
  assert.match(wxml, /aria-label="关闭弹窗欣赏蛋糕"/, '关闭按钮应有可读文案')
  assert.match(wxml, /再看结果/, '应提供重新打开入口')
  assert.match(wxml, /admireMode/, '欣赏模式应隐藏操作面板')
  assert.doesNotMatch(wxml, /result-mask[^>]*bindtap="onCloseResultModal"/, '遮罩点击不应关闭')
})

test('弹窗样式满足触控尺寸与配色规范', () => {
  const wxss = read('miniprogram/pages/kitchen/kitchen.wxss')
  assert.match(wxss, /\.result-close\{[^}]*width:88rpx/, '关闭按钮触控区应 ≥ 44px')
  assert.match(wxss, /\.result-close\{[^}]*height:88rpx/)
  assert.match(wxss, /\.result-admire\{[^}]*height:88rpx/, '主按钮高 88rpx')
  assert.match(wxss, /background:#2B1D16/, '面板底色深可可棕')
  assert.match(wxss, /#D9A441/, '蜂蜜金强调色')
  assert.match(wxss, /rgba\(20,12,8,\.56\)/, '遮罩色')
  assert.match(wxss, /cubic-bezier\(\.34,1\.56,\.64,1\)/, '入场弹簧曲线')
  assert.match(wxss, /animation-delay:80ms/, '数据交错 80ms')
  assert.match(wxss, /max-height:80vh/, '短屏卡片最大高度')
  assert.doesNotMatch(wxss, /0 4px 8px rgba\(0,0,0,\.5\)/, '不应使用廉价阴影')
})

// 2026-12-07 追加：模拟器实测发现原生 webgl canvas 层级高于普通 view，弹窗卡片被 canvas 盖住、
// 遮罩只盖住非 canvas 区域。修复沿用订单详情浮层做法：弹窗期间隐藏 canvas 并显示截帧背景。
test('弹窗期间隐藏原生 canvas 并显示截帧背景', () => {
  const wxml = read('miniprogram/pages/kitchen/kitchen.wxml')
  const canvas = wxml.slice(wxml.indexOf('id="glcanvas"') - 200, wxml.indexOf('id="glcanvas"') + 400)
  assert.match(canvas, /hidden="\{\{[^}]*resultModalOpen/, '弹窗打开时必须隐藏原生 canvas')
  assert.match(wxml, /wx:if="\{\{orderDetailsOpen \|\| resultModalOpen\}\}" class="scene-still"/, '弹窗期间应显示截帧背景')
})

test('打开弹窗前先截帧，关闭与离开 result 时清理背景', () => {
  const source = read('miniprogram/pages/kitchen/finishing.js')
  assert.match(source, /captureResultBackdrop\(\)\s*\{[\s\S]*?toDataURL\('image\/jpeg'/, '应提供截帧方法')
  const produce = source.slice(source.indexOf('onProduce()'), source.indexOf('onCloseResultModal'))
  assert.match(produce, /resultBackdrop:\s*this\.captureResultBackdrop\(\)/, '出品打开弹窗时应带截帧背景')
  const close = source.slice(source.indexOf('onCloseResultModal()'), source.indexOf('onReopenResult()'))
  assert.match(close, /resultBackdrop:\s*''/, '关闭弹窗应清掉截帧背景')
  const reopen = source.slice(source.indexOf('onReopenResult()'), source.indexOf('onGoShop()'))
  assert.match(reopen, /resultBackdrop:\s*this\.captureResultBackdrop\(\)/, '重新打开应重新截帧')
  const next = source.slice(source.indexOf('onNextOrder()'))
  assert.match(next, /resultBackdrop:\s*''/, '再接一单应清掉截帧背景')
})

test('欣赏模式隐藏底部提示条，避免残留半行文字', () => {
  const wxml = read('miniprogram/pages/kitchen/kitchen.wxml')
  assert.match(wxml, /class="hud hud-tip" wx:if="\{\{!error && !admireMode\}\}"/)
})
