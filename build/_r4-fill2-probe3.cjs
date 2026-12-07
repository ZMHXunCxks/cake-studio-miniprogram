// 第四轮排查 3（只读）：只测「存档断点恢复到第二层夹心」这一条路径，逐步打日志
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')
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
    await m.evaluate(() => { getCurrentPages().pop().startBaking() })
    await wait(5200 + 3800)
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)
    for (let cut = 0; cut < 2; cut++) {
      await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
      for (let i = 0; i < 60; i++) {
        if (await m.evaluate(() => !!getCurrentPages().pop().cutMotion)) break
        await wait(150)
      }
      await wait(4400)
      await settle(m)
    }
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ spreadProgress: 80, appliedCream: p.data.order.cream })
      p.onPipeDone()
    })
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ spreadProgress: 85 })
      p.onSpreadDone()
    })
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const total = (p.data.order.fillings || []).reduce((s, f) => s + (f.count || 0), 0)
      p.fruitCount = total
      p.setData({ fruitCount: total })
      p.onNextLayer()
    })
    await wait(900)
    await settle(m)
    console.log('到达 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    await m.evaluate(() => { getCurrentPages().pop().saveCheckpoint() })
    await wait(500)
    console.log('已存断点')
    await enterKitchen(m)
    console.log('已重进页面')
    await wait(1500)
    console.log('恢复后 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    const basic = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        phase: p.data.phase,
        ready: p.data.ready,
        layerBusy: !!p.data.layerBusy,
        viewMode: !!p.data.viewMode,
        reworking: !!p.data.reworking,
        title: p.data.transitionTitle || '',
        slices: p.slices ? p.slices.map(s => ({ visible: s.visible, pos: s.position.toArray().map(v => +v.toFixed(4)) })) : null,
        cake: p.cake ? p.cake.position.toArray().map(v => +v.toFixed(4)) : null,
        fillings: p.fillings ? p.fillings.length : null,
        renderPaused: !!p.data.renderPaused,
        err: p.lastRenderError || null
      }
    })
    console.log('基础状态', JSON.stringify(basic))
    log.basic = basic

    const diag = await m.evaluate(() => {
      try {
        const p = getCurrentPages().pop()
        const V = p.camera.position.constructor
        const disc = p.currentTargets()[0].ridge
        const cakeWorld = p.cake.getWorldPosition(new V())
        const sliceWorld = p.slices[1].getWorldPosition(new V())
        const topY = sliceWorld.y + p.SLICE_H / 2
        const toScreen = (w) => {
          const n = w.clone().project(p.camera)
          return { x: Math.round((n.x * 0.5 + 0.5) * p.width), y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
        }
        const probes = []
        for (const r of [0, 0.05, 0.1]) {
          for (let a = 0; a < 8; a++) {
            const s = toScreen(new V(cakeWorld.x + Math.cos(a * Math.PI / 4) * r, topY, cakeWorld.z + Math.sin(a * Math.PI / 4) * r))
            const hit = p.assemblyHit(s)
            probes.push({ r, a, sx: s.x, sy: s.y, hit: !!hit })
          }
        }
        const before = p.data.spreadProgress
        const errs = []
        const s = toScreen(new V(cakeWorld.x + 0.03, topY, cakeWorld.z + 0.02))
        try {
          p.onTouchStart({ touches: [s] })
          for (let i = 1; i <= 10; i++) p.onTouchMove({ touches: [{ x: s.x + i * 3, y: s.y + i * 2 }] })
          p.onTouchEnd({ type: 'touchend' })
        } catch (e) { errs.push(String(e && e.message || e)) }
        return {
          discWorld: disc.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)),
          discVisible: disc.visible,
          discParentIsSlice: p.slices.indexOf(disc.parent),
          sliceWorld: sliceWorld.toArray().map(v => +v.toFixed(4)),
          topY: +topY.toFixed(4),
          hitCount: probes.filter(x => x.hit).length,
          probeTotal: probes.length,
          paintBefore: before,
          paintAfter: p.data.spreadProgress,
          errs
        }
      } catch (e) { return { error: String(e && e.stack || e) } }
    })
    console.log('恢复后诊断', JSON.stringify(diag))
    log.diag = diag
    await wait(500)
    await shotPage(m, path.join(out, 'fill2-restored.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'fill2-probe3.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
