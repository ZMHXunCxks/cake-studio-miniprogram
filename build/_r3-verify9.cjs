// 第三轮验证 9：子步骤切换播过渡卡片，画布高度变化被卡片盖住；烘烤仍不播卡片；延后回调能执行
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')
const log = {}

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
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await settle(m)
    // 烘烤：不应播卡片
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.startBaking() })
    await wait(300)
    const baking = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { phase: p.data.phase, title: p.data.transitionTitle, stage: p.data.transitionStage }
    })
    console.log('开始烘烤', JSON.stringify(baking))
    log.baking = baking
    await wait(5200)
    await wait(3600)
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)

    // 第一刀：阶段没变，不应播卡片
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await wait(4300)
    const cut1 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { phase: p.data.phase, title: p.data.transitionTitle, stage: p.data.transitionStage, sliceCount: p.data.sliceCount }
    })
    console.log('第一刀后', JSON.stringify(cut1))
    log.cut1 = cut1
    await settle(m)

    // 第二刀：阶段变了，应播卡片；采样画布高度变化的时机
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._probe = []
      const t0 = Date.now()
      p._probeTimer = setInterval(() => {
        p._probe.push({ t: Date.now() - t0, phase: p.data.phase, stage: p.data.transitionStage, title: p.data.transitionTitle, from: p.data.transitionFrom, h: p.height })
      }, 16)
    })
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await wait(3600)
    await shotPage(m, path.join(out, 'cut2-card.png'))
    await wait(1200)
    await shotPage(m, path.join(out, 'cut2-card-moving.png'))
    await wait(1600)
    const samples = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      clearInterval(p._probeTimer)
      return p._probe
    })
    // 画布高度变化发生在哪个舞台
    let prev = null
    const changes = []
    const timeline = []
    let lastKey = ''
    for (const s of samples) {
      const key = s.phase + '|' + s.stage + '|' + s.title + '|' + s.from
      if (key !== lastKey) { timeline.push({ t: s.t, phase: s.phase, stage: s.stage, title: s.title, from: s.from }); lastKey = key }
      if (prev && Math.abs(s.h - prev.h) > 0.5) changes.push({ t: s.t, from: +prev.h.toFixed(1), to: +s.h.toFixed(1), stage: s.stage })
      prev = s
    }
    console.log('时间线', JSON.stringify(timeline))
    console.log('画布高度变化', JSON.stringify(changes))
    const end = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { phase: p.data.phase, title: p.data.transitionTitle, sliceCount: p.data.sliceCount, error: p.lastRenderError || null, renderPaused: p.data.renderPaused }
    })
    console.log('第二刀后', JSON.stringify(end))
    log.cut2 = { timeline, changes, end }

    // 子步骤卡片文案
    const cues = []
    for (const [fromPhase, toPhase] of [['fill1Pipe', 'fill1Spread'], ['fill1Spread', 'fill1Fruit'], ['fill1Fruit', 'fill2Pipe'], ['fill2Pipe', 'fill2Spread'], ['fill2Spread', 'fill2Fruit'], ['coatPipe', 'coatSpread']]) {
      await m.evaluate((fromPhase, toPhase) => {
        const p = getCurrentPages().pop()
        p.finishPhaseTransition(true)
        p.setData({ phase: fromPhase, transitionTitle: '', transitionStage: '' })
        p.advancePhase({ phase: toPhase, stages: p.buildStagesFor(toPhase) }, '组装')
      }, fromPhase, toPhase)
      await wait(200)
      const c = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return { from: p.data.transitionFrom, title: p.data.transitionTitle, stage: p.data.transitionStage }
      })
      cues.push(Object.assign({ to: toPhase }, c))
      console.log(fromPhase, '→', toPhase, JSON.stringify(c))
      await settle(m)
    }
    log.cues = cues

    // 延后回调：过渡期间登记，过渡结束后执行
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ phase: 'fill1Spread', transitionTitle: '', transitionStage: '' })
      p.advancePhase({ phase: 'fill1Fruit', stages: p.buildStagesFor('fill1Fruit') }, '组装')
      p._afterRan = false
      p.afterTransition(() => { p._afterRan = true })
    })
    const during = await m.evaluate(() => !!getCurrentPages().pop()._afterRan)
    await wait(2400)
    const after = await m.evaluate(() => !!getCurrentPages().pop()._afterRan)
    console.log('延后回调 过渡中=', during, '过渡后=', after)
    log.afterTransition = { during, after }
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log9.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
