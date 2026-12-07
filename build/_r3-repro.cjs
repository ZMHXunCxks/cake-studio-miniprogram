// 第三轮复现：切完第一刀后画面暂停（renderPaused）到底抛了什么错
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (typeof p.applyOrder === 'function') p.applyOrder()
      else if (typeof p.syncOrderOptions === 'function') p.syncOrderOptions()
    })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    for (let i = 0; i < 60; i++) {
      const busy = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true); return true }
        return false
      })
      if (!busy) break
      await wait(200)
    }
    await wait(300)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    const mats = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const kind = o => Array.isArray(o) ? 'array(' + o.length + ')' : (o && o.color ? 'single' : String(o))
      return {
        remainder: kind(p.remainder.material),
        slice0: kind(p.slices[0].material),
        sponge: kind(p.sponge.material)
      }
    })
    console.log('材质形态', JSON.stringify(mats))
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await wait(3600)
    const st = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        renderPaused: p.data.renderPaused,
        lastRenderError: p.lastRenderError || null,
        cutting: p.data.cutting,
        sliceCount: p.data.sliceCount,
        phase: p.data.phase,
        cutMotion: !!p.cutMotion,
        stopLoop: !!p.stopLoop
      }
    })
    console.log('切完第一刀后状态', JSON.stringify(st, null, 1))
    await shotScene(m, path.join(out, 'repro-cut-scene.png'))
    await shotPage(m, path.join(out, 'repro-cut-page.png'))
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
