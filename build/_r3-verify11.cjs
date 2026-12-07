// 第三轮验证 11：真实过渡期间画布是否隐藏、卡片是否盖住整个画面
const path = require('path')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

async function settle(m) {
  for (let i = 0; i < 80; i++) {
    const busy = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true); return true }
      return false
    })
    if (!busy) break
    await wait(200)
  }
  await wait(400)
}

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 2, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)
    await shotPage(m, path.join(out, 'transition-0-before.png'))

    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'fill1Pipe', stages: p.buildStagesFor('fill1Pipe') }, '组装')
    })
    // 等到 moving 立刻截图
    let stage = ''
    for (let i = 0; i < 60; i++) {
      stage = await m.evaluate(() => getCurrentPages().pop().data.transitionStage)
      if (stage === 'moving') break
      await wait(40)
    }
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        stage: p.data.transitionStage,
        cover: p.data.transitionCover,
        stillKB: Math.round((p.data.transitionStill || '').length / 1024),
        from: p.data.transitionFrom, title: p.data.transitionTitle,
        canvasH: p.height
      }
    })
    console.log('moving 状态', JSON.stringify(info))
    await shotPage(m, path.join(out, 'transition-1-moving.png'))
    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { stage: p.data.transitionStage, cover: p.data.transitionCover }
    })
    console.log('截图后', JSON.stringify(after))
    await wait(1500)
    const end = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { phase: p.data.phase, cover: p.data.transitionCover, still: p.data.transitionStill, title: p.data.transitionTitle, error: p.lastRenderError || null, canvasH: p.height }
    })
    console.log('过渡结束', JSON.stringify(end))
    await shotPage(m, path.join(out, 'transition-2-after.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
