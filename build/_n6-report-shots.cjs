// N6 修复验证：走真实 onReopenResult 路径打开弹窗并整页截图（不触发结算，不写存档）
const path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'report-20261207')
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const s = Date.now()
  while (Date.now() - s < ms) { if (await m.evaluate(fn)) return; await wait(150) }
  throw Error('Timeout: ' + label)
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'kitchen ready')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(700)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({
        phase: 'result', score: 92, stars: 3, coinsEarned: 168,
        leveledUp: true, level: 6, admireMode: true,
        resultModalOpen: false, resultModalLeaving: false,
        tip: '出品完成！点「再接一单」开始新的订单'
      })
    })
    await wait(500)
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.onReopenResult()
      return { open: p.data.resultModalOpen, backdropLen: (p.data.resultBackdrop || '').length, phase: p.data.phase }
    })
    console.log('OPEN', JSON.stringify(info))
    await wait(1200)
    await m.screenshot({ path: path.join(out, 'n6-modal-after.png') })
    const state = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { open: p.data.resultModalOpen, admire: p.data.admireMode, backdrop: (p.data.resultBackdrop || '').slice(0, 30) }
    })
    console.log('STATE', JSON.stringify(state))
    // 关闭弹窗进欣赏模式，确认 canvas 恢复显示
    await m.evaluate(() => getCurrentPages().pop().onCloseResultModal())
    await wait(900)
    await m.screenshot({ path: path.join(out, 'n6-admire-after.png') })
    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { open: p.data.resultModalOpen, admire: p.data.admireMode, backdrop: p.data.resultBackdrop }
    })
    console.log('CLOSED', JSON.stringify(after))
    console.log('KEYS', JSON.stringify(await m.evaluate(() => wx.getStorageInfoSync().keys)))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
