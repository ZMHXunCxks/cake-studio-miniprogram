// 探查：过渡卡片在 stage 下的实际位置与尺寸
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    for (const stage of ['out', 'moving', 'in']) {
      await m.evaluate((stage) => {
        const p = getCurrentPages().pop()
        p.setData({ transitionFrom: '切片完成', transitionTitle: '夹第一层奶油', transitionStage: stage })
      }, stage)
      await wait(500)
      const rects = await m.evaluate(async () => {
        const p = getCurrentPages().pop()
        const q = wx.createSelectorQuery().in(p)
        const names = ['.stage', '.phase-bridge', '.canvas-viewport', '.hud-top', '.hud.op-panel']
        const res = await new Promise(resolve => {
          names.forEach(n => q.select(n).boundingClientRect())
          q.exec(r => resolve(r))
        })
        const out = {}
        names.forEach((n, i) => { const r = res[i]; out[n] = r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null })
        return out
      })
      console.log(stage, JSON.stringify(rects))
    }
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
