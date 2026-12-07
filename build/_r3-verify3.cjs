// 第三轮验证 3：真实烘烤后（有可见蛋糕）切两刀
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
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
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.startBaking() })
    await wait(5400)   // 烘烤 5s
    await wait(3600)   // 震模 + 倒扣 + 翻回 + 脱模
    await settle(m)
    const before = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { phase: p.data.phase, cakeVisible: p.cake.visible, panVisible: p.pan.visible, sponge: p.sponge.visible }
    })
    console.log('烘烤后', JSON.stringify(before))
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    const atSlice = await m.evaluate(() => { const p = getCurrentPages().pop(); return { phase: p.data.phase, transition: p.data.transitionTitle } })
    console.log('进入切片', JSON.stringify(atSlice))
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)
    await shotScene(m, path.join(out, 'real-0-before-cut.png'))
    const cuts = []
    for (let n = 1; n <= 2; n++) {
      await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
      for (let i = 0; i < 60; i++) {
        const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
        if (ok) break
        await wait(150)
      }
      await wait(2700)
      await shotScene(m, path.join(out, `real-cut${n}-mid.png`))
      await wait(1500)
      const st = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          renderPaused: p.data.renderPaused, error: p.lastRenderError || null,
          cutting: p.data.cutting, sliceCount: p.data.sliceCount, phase: p.data.phase,
          visible: { sponge: p.sponge.visible, remainder: p.remainder.visible, slices: p.slices.map(s => s.visible) }
        }
      })
      cuts.push(Object.assign({ cut: n }, st))
      console.log('切片', n, JSON.stringify(st))
      await shotScene(m, path.join(out, `real-cut${n}-done.png`))
      await settle(m)
    }
    log.before = before
    log.cuts = cuts
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log3.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
