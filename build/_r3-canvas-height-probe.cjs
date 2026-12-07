// 量各阶段画布高度，找出哪些阶段切换会让画布尺寸突变
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')

const PHASES = ['weigh', 'separate', 'yolkMix', 'whip', 'foldReady', 'fold', 'bake', 'nozzlePlace', 'nozzleScrew',
  'slice', 'fill1Pipe', 'fill1Spread', 'fill1Fruit', 'fill2Pipe', 'fill2Spread', 'fill2Fruit',
  'coatPipe', 'coatSpread', 'pipe', 'deco', 'write']

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(500)
    const rows = []
    for (const phase of PHASES) {
      await m.evaluate((phase) => {
        const p = getCurrentPages().pop()
        p.finishPhaseTransition && p.finishPhaseTransition(true)
        p.phaseTransition = null
        p.setData({ phase, stages: p.buildStagesFor(phase), transitionTitle: '', transitionStage: '' })
      }, phase)
      await wait(700)
      const h = await m.evaluate(async () => {
        const p = getCurrentPages().pop()
        const rect = await new Promise(resolve => wx.createSelectorQuery().in(p).select('.canvas-viewport').boundingClientRect().exec(r => resolve(r[0])))
        return { h: rect ? +rect.height.toFixed(1) : null, pageH: p.data.canvasHeight }
      })
      rows.push({ phase, ...h })
      console.log(phase.padEnd(12), '画布高', h.h)
    }
    console.log('--- 相邻阶段高度差 ---')
    for (let i = 1; i < rows.length; i++) {
      const d = +(rows[i].h - rows[i - 1].h).toFixed(1)
      if (Math.abs(d) > 0.5) console.log(rows[i - 1].phase, '→', rows[i].phase, d)
    }
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
