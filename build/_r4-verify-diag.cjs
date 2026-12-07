// 第四轮验证（诊断条）：正常走到第二层夹心，真实触摸一次，截整页看诊断条
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')

async function settle(m) {
  for (let i = 0; i < 60; i++) {
    const busy = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.phaseTransition) { p.finishPhaseTransition(true); return true }
      return false
    })
    if (!busy) break
    await wait(200)
  }
  await wait(300)
}

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await settle(m)
    await m.evaluate(() => { getCurrentPages().pop().startBaking() })
    await wait(5400)
    for (let i = 0; i < 80; i++) { if (await m.evaluate(() => getCurrentPages().pop().data.phase === 'nozzlePlace')) break; await wait(250) }
    await settle(m)
    console.log('烘烤冷却后 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))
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
    await settle(m)
    for (let i = 0; i < 40; i++) {
      if (!(await m.evaluate(() => !!getCurrentPages().pop().data.layerBusy))) break
      await wait(150)
    }
    await wait(600)
    console.log('到达 phase =', await m.evaluate(() => getCurrentPages().pop().data.phase))

    const page = await m.currentPage()
    const canvas = await page.$('#glcanvas')
    const rect = await canvas.offset()
    const pt = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const cakeWorld = p.cake.getWorldPosition(new V())
      const topY = p.slices[1].getWorldPosition(new V()).y + p.SLICE_H / 2
      const n = new V(cakeWorld.x + 0.02, topY, cakeWorld.z + 0.01).project(p.camera)
      return { x: Math.round((n.x * 0.5 + 0.5) * p.width), y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
    })
    const bx = (rect.left || 0) + pt.x, by = (rect.top || 0) + pt.y
    await canvas.touchstart({ touches: [{ clientX: bx, clientY: by }], changedTouches: [{ clientX: bx, clientY: by }] })
    for (let i = 1; i <= 10; i++) {
      await canvas.touchmove({ touches: [{ clientX: bx + i * 3, clientY: by + i * 2 }], changedTouches: [{ clientX: bx + i * 3, clientY: by + i * 2 }] })
      await wait(40)
    }
    await canvas.touchend({ touches: [], changedTouches: [{ clientX: bx + 30, clientY: by + 20 }] })
    await wait(700)
    const line = await m.evaluate(() => getCurrentPages().pop().data.debugLine)
    const progress = await m.evaluate(() => getCurrentPages().pop().data.spreadProgress)
    console.log('诊断条:', line)
    console.log('进度:', progress)
    try { await shotPage(m, path.join(out, 'debug-line.png')) } catch (e) { console.log('整页截图超时（不影响诊断文字）') }
    fs.writeFileSync(path.join(out, 'debug-line.txt'), line + '\n进度 ' + progress + '\n')
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
