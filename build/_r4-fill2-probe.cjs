// 第四轮排查（只读）：复现「第二层夹心不能挤奶油」，把守卫、射线命中、目标网格状态全部打出来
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
    console.log('切完两刀 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    // 第一层：直接把覆盖率调到门槛，走页面自己的收尾逻辑（不改动任何项目代码）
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
    console.log('第一层抹平后 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    // 铺水果：直接把计数调到订单要求，然后盖第二层
    const need = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const fillings = p.data.order.fillings || []
      const total = fillings.reduce((s, f) => s + (f.count || 0), 0)
      p.fruitCount = total
      p.setData({ fruitCount: total })
      p.onNextLayer()
      return total
    })
    console.log('订单夹心份数', need)
    await wait(800)
    console.log('盖层后 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))
    await settle(m)
    console.log('过渡结束 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase), 'layerBusy =', await m.evaluate(() => !!getCurrentPages().pop().data.layerBusy))
    for (let i = 0; i < 40; i++) {
      const busy = await m.evaluate(() => !!getCurrentPages().pop().data.layerBusy)
      if (!busy) break
      await wait(150)
    }
    await wait(500)
    console.log('准备截图')
    await shotPage(m, path.join(out, 'fill2-start.png'))
    console.log('截图完成')

    const diag = await m.evaluate(() => {
      try {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const targets = p.currentTargets()
      const info = targets.map(t => ({
        kind: t.kind,
        ridge: {
          visible: t.ridge.visible,
          world: t.ridge.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)),
          side: t.ridge.material.side,
          transparent: t.ridge.material.transparent,
          alphaTest: t.ridge.material.alphaTest,
          hasUV: !!t.ridge.geometry.attributes.uv,
          geo: t.ridge.geometry.type,
          parent: t.ridge.parent && t.ridge.parent.name,
          scale: t.ridge.getWorldScale(new V()).toArray().map(v => +v.toFixed(3))
        },
        smooth: {
          visible: t.smooth.visible,
          world: t.smooth.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)),
          side: t.smooth.material.side,
          hasUV: !!t.smooth.geometry.attributes.uv,
          parent: t.smooth.parent && t.smooth.parent.name
        }
      }))
      // 可见的蛋糕顶层：第二片（已叠回）顶面
      const slice = p.slices[1]
      const sliceWorld = slice.getWorldPosition(new V())
      const topY = sliceWorld.y + p.SLICE_H / 2
      const cakeWorld = p.cake.getWorldPosition(new V())
      const toScreen = (w) => {
        const n = w.clone().project(p.camera)
        return { x: Math.round((n.x * 0.5 + 0.5) * p.width), y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
      }
      const probes = []
      for (const r of [0, 0.04, 0.08, 0.12]) {
        for (let a = 0; a < 8; a++) {
          const x = Math.cos(a * Math.PI / 4) * r, z = Math.sin(a * Math.PI / 4) * r
          const s = toScreen(new V(cakeWorld.x + x, topY, cakeWorld.z + z))
          const hit = p.assemblyHit(s)
          probes.push({
            r, a, sx: s.x, sy: s.y,
            hit: !!hit,
            obj: hit ? (hit.hit.object === hit.target.ridge ? 'ridge' : 'smooth') : null,
            uv: hit && hit.hit.uv ? [+hit.hit.uv.x.toFixed(3), +hit.hit.uv.y.toFixed(3)] : null,
            point: hit ? hit.hit.point.toArray().map(v => +v.toFixed(4)) : null
          })
        }
      }
      return {
        phase: p.data.phase,
        guards: {
          layerBusy: !!p.data.layerBusy,
          reworking: !!p.data.reworking,
          viewMode: !!p.data.viewMode,
          transitionTitle: p.data.transitionTitle || '',
          cutting: !!p.data.cutting,
          sliceAnims: p.sliceAnims.length,
          appliedCream: p.data.appliedCream || '',
          spreadProgress: p.data.spreadProgress
        },
        cakeWorld: cakeWorld.toArray().map(v => +v.toFixed(4)),
        sliceWorld: sliceWorld.toArray().map(v => +v.toFixed(4)),
        topY: +topY.toFixed(4),
        SLICE_H: p.SLICE_H,
        targets: info,
        probes,
        hitCount: probes.filter(x => x.hit).length,
        probeTotal: probes.length,
        lastRenderError: p.lastRenderError || null,
        renderPaused: !!p.data.renderPaused
      }
      } catch (e) {
        return { error: String(e && e.stack || e) }
      }
    })
    if (diag.error) { console.log('诊断异常', diag.error); throw new Error('诊断异常') }
    console.log('守卫', JSON.stringify(diag.guards))
    console.log('蛋糕中心', diag.cakeWorld, '第二片', diag.sliceWorld, '顶面 y', diag.topY, 'SLICE_H', diag.SLICE_H)
    console.log('目标网格', JSON.stringify(diag.targets, null, 1))
    console.log('射线命中', diag.hitCount + '/' + diag.probeTotal)
    console.log('命中样本', JSON.stringify(diag.probes.filter(x => x.r === 0.04 || x.r === 0.12).slice(0, 6)))
    log.diag = diag

    // 真实触摸链路：按下 → 拖动 → 松手
    const touch = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const cakeWorld = p.cake.getWorldPosition(new V())
      const topY = p.slices[1].getWorldPosition(new V()).y + p.SLICE_H / 2
      const n = new V(cakeWorld.x, topY, cakeWorld.z).project(p.camera)
      const x = Math.round((n.x * 0.5 + 0.5) * p.width), y = Math.round((1 - (n.y * 0.5 + 0.5)) * p.height)
      const before = p.data.spreadProgress
      const errs = []
      try {
        p.onTouchStart({ touches: [{ x, y }] })
        for (let i = 1; i <= 12; i++) {
          p.onTouchMove({ touches: [{ x: x + i * 3, y: y + i * 2 }] })
        }
        p.onTouchEnd({ type: 'touchend' })
      } catch (e) { errs.push(String(e && e.message || e)) }
      return {
        at: { x, y },
        gestureKind: p.gesture ? p.gesture.kind : null,
        before,
        after: p.data.spreadProgress,
        covered: Object.keys(p.covered || {}).length,
        appliedCream: p.data.appliedCream || '',
        errs
      }
    })
    console.log('真实触摸链路', JSON.stringify(touch))
    log.touch = touch

    await wait(600)
    await shotPage(m, path.join(out, 'fill2-after-touch.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'fill2-probe.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
