// 第四轮排查 4（只读）：用模拟器派发的【真实触摸事件】在第二层夹心挤奶油，看事件是否到达画布、是否命中、进度是否涨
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
    for (let i = 0; i < 40; i++) {
      if (!(await m.evaluate(() => !!getCurrentPages().pop().data.layerBusy))) break
      await wait(150)
    }
    await wait(600)

    const page = await m.currentPage()
    const canvas = await page.$('#glcanvas')
    const rect = await canvas.offset()
    const size = await canvas.size()
    console.log('画布元素 offset', JSON.stringify(rect), 'size', JSON.stringify(size))
    log.canvas = { rect, size }

    // 蛋糕顶面中心的屏幕坐标（相对画布元素）
    const pt = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const cakeWorld = p.cake.getWorldPosition(new V())
      const topY = p.slices[1].getWorldPosition(new V()).y + p.SLICE_H / 2
      const n = new V(cakeWorld.x + 0.02, topY, cakeWorld.z + 0.01).project(p.camera)
      return {
        x: Math.round((n.x * 0.5 + 0.5) * p.width),
        y: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height),
        canvasRect: p.canvasRect,
        width: p.width,
        height: p.height,
        before: p.data.spreadProgress
      }
    })
    console.log('目标点（画布内坐标）', JSON.stringify(pt))
    log.pt = pt

    // 真实触摸：按下 → 拖动 → 松手（坐标用 clientX/clientY，页面绝对坐标）
    const baseX = (rect.left || 0) + pt.x
    const baseY = (rect.top || 0) + pt.y
    await canvas.touchstart({ touches: [{ clientX: baseX, clientY: baseY }], changedTouches: [{ clientX: baseX, clientY: baseY }] })
    for (let i = 1; i <= 12; i++) {
      await canvas.touchmove({ touches: [{ clientX: baseX + i * 3, clientY: baseY + i * 2 }], changedTouches: [{ clientX: baseX + i * 3, clientY: baseY + i * 2 }] })
      await wait(30)
    }
    await canvas.touchend({ touches: [], changedTouches: [{ clientX: baseX + 36, clientY: baseY + 24 }] })
    await wait(500)

    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        spreadProgress: p.data.spreadProgress,
        appliedCream: p.data.appliedCream || '',
        covered: Object.keys(p.covered || {}).length,
        gesture: p.gesture ? p.gesture.kind : null,
        lastRenderError: p.lastRenderError || null
      }
    })
    console.log('真实触摸后', JSON.stringify(after))
    log.after = after
    await shotPage(m, path.join(out, 'fill2-real-touch.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'real-touch.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
