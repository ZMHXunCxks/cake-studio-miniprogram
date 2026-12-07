// 诊断：弹窗卡片是否被 webgl canvas 层级遮挡（setData 模拟弹窗，不触发结算，不写存档）
const path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'report-20261207')
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const s = Date.now()
  while (Date.now() - s < ms) { if (await m.evaluate(fn)) return; await wait(150) }
  throw Error('Timeout: ' + label)
}
async function pageShot(m, name) {
  await m.screenshot({ path: path.join(out, name + '.png') })
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'kitchen ready')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({
        phase: 'result', score: 92, stars: 3, coinsEarned: 168,
        leveledUp: true, level: 6,
        resultModalOpen: true, resultModalLeaving: false, admireMode: false,
        tip: '出品完成！点「再接一单」开始新的订单'
      })
    })
    await wait(1200)
    const rect = await m.evaluate(() => new Promise(resolve => {
      wx.createSelectorQuery().in(getCurrentPages().pop())
        .select('.result-card').boundingClientRect()
        .select('.result-mask').boundingClientRect()
        .select('#glcanvas').boundingClientRect()
        .exec(res => resolve(res.map(r => r && { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) })))
    }))
    console.log('RECT', JSON.stringify(rect))
    await pageShot(m, '_n6-probe-canvas-visible')

    // 隐藏 canvas 后再截，判断是否层级遮挡
    await m.evaluate(() => getCurrentPages().pop().setData({ renderPaused: true }))
    await wait(700)
    await pageShot(m, '_n6-probe-canvas-hidden')
    await m.evaluate(() => getCurrentPages().pop().setData({ renderPaused: false }))
    await wait(400)
    const keys = await m.evaluate(() => wx.getStorageInfoSync().keys)
    console.log('KEYS', JSON.stringify(keys))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
