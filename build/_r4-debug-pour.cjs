// 调试：入模动画为何卡住
const path = require('path')
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'foldReady', subStep: 5, stirProgress: 0, tip: '蛋白霜直立尖角' })
    })
    await wait(1500)
    await m.evaluate(() => { getCurrentPages().pop().onFoldTap() })
    await wait(1500)
    console.log('phase', await m.evaluate(() => getCurrentPages().pop().data.phase))

    const r = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const errs = []
      try {
        p.completeStir()
      } catch (e) {
        errs.push('completeStir: ' + String(e && e.stack || e))
      }
      return { errs, pouring: !!p._pourAnim, defaultView: !!p._defaultView }
    })
    console.log('调用 completeStir', JSON.stringify(r))

    for (let i = 0; i < 6; i++) {
      await wait(500)
      const s = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          pouring: !!p._pourAnim,
          phase: p.data.phase,
          bowl: p.bowlA.group.position.toArray().map(v => +v.toFixed(3)),
          scaleY: +p.cake.scale.y.toFixed(3),
          stream: !!(p._batterStream && p._batterStream.points.visible),
          err: p.lastRenderError || null,
          paused: !!p.data.renderPaused
        }
      })
      console.log('t+' + ((i + 1) * 500), JSON.stringify(s))
    }
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
