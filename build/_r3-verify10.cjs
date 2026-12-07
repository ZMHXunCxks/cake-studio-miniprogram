// 第三轮验证 10：定格过渡卡片的 out / moving 两个状态截图
const path = require('path')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.finishPhaseTransition(true)
      p.setData({ phase: 'slice', sliceCount: 2, stages: p.buildStagesFor('slice'), transitionTitle: '', transitionStage: '' })
    })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ transitionFrom: '切片完成', transitionTitle: '夹第一层奶油', transitionStage: 'out' })
    })
    await wait(300)
    await shotPage(m, path.join(out, 'card-state-out.png'))
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ transitionStage: 'moving' })
    })
    await wait(300)
    await shotPage(m, path.join(out, 'card-state-moving.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
