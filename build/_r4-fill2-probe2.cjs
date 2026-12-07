// 第四轮排查 2（只读）：真实手绘第一层 + 真实摆水果 → 第二层夹心诊断；再测「存档断点恢复」路径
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

// 在页面里对当前目标圆面做真实触摸描边，直到覆盖率达到门槛
async function paintUntil(m, target) {
  return m.evaluate((target) => {
    const p = getCurrentPages().pop()
    const V = p.camera.position.constructor
    const disc = p.currentTargets()[0].ridge
    const c = disc.getWorldPosition(new V())
    const toScreen = (w) => {
      const n = w.clone().project(p.camera)
      return { x: Math.round((n.x * 0.5 + 0.5) * p.width), y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
    }
    let strokes = 0
    const errs = []
    for (let r = 0.015; r <= 0.135 && p.data.spreadProgress < target; r += 0.012) {
      for (let a = 0; a < 16 && p.data.spreadProgress < target; a++) {
        const pts = []
        for (let k = 0; k < 6; k++) {
          const ang = (a + k / 6) * Math.PI / 8
          pts.push(toScreen(new V(c.x + Math.cos(ang) * r, c.y, c.z + Math.sin(ang) * r)))
        }
        try {
          p.onTouchStart({ touches: [pts[0]] })
          for (const q of pts.slice(1)) p.onTouchMove({ touches: [q] })
          p.onTouchEnd({ type: 'touchend' })
        } catch (e) { errs.push(String(e && e.message || e)) }
        strokes++
      }
    }
    return { strokes, progress: p.data.spreadProgress, appliedCream: p.data.appliedCream || '', errs: errs.slice(0, 3) }
  }, target)
}

async function diagnose(m, tag) {
  const diag = await m.evaluate(() => {
    try {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const targets = p.currentTargets()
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
      const disc = targets[0].ridge
      const before = p.data.spreadProgress
      const errs = []
      const s = toScreen(new V(cakeWorld.x + 0.03, topY, cakeWorld.z + 0.02))
      try {
        p.onTouchStart({ touches: [s] })
        for (let i = 1; i <= 10; i++) p.onTouchMove({ touches: [{ x: s.x + i * 3, y: s.y + i * 2 }] })
        p.onTouchEnd({ type: 'touchend' })
      } catch (e) { errs.push(String(e && e.message || e)) }
      return {
        phase: p.data.phase,
        guards: {
          layerBusy: !!p.data.layerBusy, reworking: !!p.data.reworking, viewMode: !!p.data.viewMode,
          transitionTitle: p.data.transitionTitle || '', cutting: !!p.data.cutting,
          sliceAnims: p.sliceAnims.length, spreadProgress: before
        },
        discWorld: disc.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)),
        discVisible: disc.visible,
        discParentIsCake: disc.parent === p.cake,
        discParentIsSlice: p.slices.indexOf(disc.parent),
        sliceWorld: sliceWorld.toArray().map(v => +v.toFixed(4)),
        topY: +topY.toFixed(4),
        hitCount: probes.filter(x => x.hit).length,
        probeTotal: probes.length,
        paintAfter: p.data.spreadProgress,
        covered: Object.keys(p.covered || {}).length,
        errs,
        lastRenderError: p.lastRenderError || null
      }
    } catch (e) { return { error: String(e && e.stack || e) } }
  })
  console.log('[' + tag + ']', JSON.stringify(diag))
  log[tag] = diag
  return diag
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
    console.log('切完两刀 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    // 真实手绘：挤第一层奶油
    const p1 = await paintUntil(m, 80)
    console.log('第一层挤奶油', JSON.stringify(p1))
    await m.evaluate(() => { getCurrentPages().pop().onPipeDone() })
    await settle(m)
    const p2 = await paintUntil(m, 85)
    console.log('第一层抹平', JSON.stringify(p2))
    await m.evaluate(() => { getCurrentPages().pop().onSpreadDone() })
    await settle(m)
    console.log('进入', await m.evaluate(() => getCurrentPages().pop().data.phase))

    // 真实摆水果：按订单要求逐个点放
    const fruit = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const disc = p.currentTargets()[0].smooth
      const c = disc.getWorldPosition(new V())
      const toScreen = (w) => {
        const n = w.clone().project(p.camera)
        return { x: Math.round((n.x * 0.5 + 0.5) * p.width), y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
      }
      const order = p.data.order
      const list = (order.fillings || []).map(f => ({ key: f.key, count: f.count }))
      const errs = []
      let placed = 0
      let idx = 0
      for (const item of list) {
        try { p.onSelectFruit({ currentTarget: { dataset: { type: item.key } } }) } catch (e) { errs.push('select:' + e.message) }
        for (let k = 0; k < item.count; k++) {
          const ang = idx * 0.9, r = 0.03 + (idx % 4) * 0.025
          idx++
          const s = toScreen(new V(c.x + Math.cos(ang) * r, c.y, c.z + Math.sin(ang) * r))
          try {
            p.onTouchStart({ touches: [s] })
            p.onTouchEnd({ type: 'touchend' })
          } catch (e) { errs.push('place:' + e.message) }
        }
      }
      return { list, fruitType: p.data.fruitType, fruitCount: p.data.fruitCount, placed, errs }
    })
    console.log('摆水果', JSON.stringify(fruit))
    await wait(800)
    const count = await m.evaluate(() => getCurrentPages().pop().data.fruitCount)
    console.log('已摆份数', count)
    await m.evaluate(() => { getCurrentPages().pop().onNextLayer() })
    await wait(900)
    await settle(m)
    for (let i = 0; i < 40; i++) {
      if (!(await m.evaluate(() => !!getCurrentPages().pop().data.layerBusy))) break
      await wait(150)
    }
    await wait(500)
    await shotPage(m, path.join(out, 'fill2-real.png'))
    await diagnose(m, '真实手绘路径')

    // 存档断点恢复路径：在第二层夹心存断点，重进页面
    await m.evaluate(() => { getCurrentPages().pop().saveCheckpoint() })
    await wait(400)
    await enterKitchen(m)
    await wait(1200)
    console.log('恢复后 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))
    await shotPage(m, path.join(out, 'fill2-restored.png'))
    await diagnose(m, '断点恢复路径')
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'fill2-probe2.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
