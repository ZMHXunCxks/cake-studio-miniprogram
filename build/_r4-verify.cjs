// 第四轮验证：任务一（无过渡页）+ 任务二（面糊入模）+ 任务三（烤箱开门飞入）+ 任务四 4.1（诊断条）
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, shotPage, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')
const log = {}

const snap = (m) => m.evaluate(() => {
  const p = getCurrentPages().pop()
  const V = p.camera.position.constructor
  return {
    phase: p.data.phase,
    title: p.data.transitionTitle === undefined ? 'undefined' : p.data.transitionTitle,
    pouring: !!p._pourAnim,
    ovenAnim: p._ovenAnim ? p._ovenAnim.kind : null,
    door: p._ovenDoor ? +p._ovenDoor.rotation.x.toFixed(4) : null,
    bowl: p.bowlA.group.position.toArray().map(v => +v.toFixed(4)),
    bowlRotZ: +p.bowlA.group.rotation.z.toFixed(4),
    batterLevel: p.bowlA.contents.finalBatter.userData.fill ? +p.bowlA.contents.finalBatter.userData.fill.level.toFixed(4) : null,
    cakeScaleY: +p.cake.scale.y.toFixed(4),
    cakeVisible: p.cake.visible,
    panVisible: p.pan.visible,
    stream: !!(p._batterStream && p._batterStream.points.visible),
    cam: p.camera.position.toArray().map(v => +v.toFixed(4)),
    err: p.lastRenderError || null,
    paused: !!p.data.renderPaused,
    debugLine: p.data.debugLine || ''
  }
})

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'foldReady', subStep: 5, stirProgress: 0, tip: '蛋白霜直立尖角，打发到位' })
    })
    await wait(1600)
    console.log('到 foldReady', JSON.stringify(await snap(m)))
    await m.evaluate(() => { getCurrentPages().pop().onFoldTap() })
    await wait(1600)
    console.log('到 fold', JSON.stringify(await snap(m)))

    // 触发翻拌完成 → 入模动画
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.completeStir() })
    await wait(700)
    await shotScene(m, path.join(out, 'pour-1-camera.png'))
    console.log('镜头回默认', JSON.stringify(await snap(m)))
    await wait(900)
    await shotScene(m, path.join(out, 'pour-2-carry.png'))
    console.log('端碗中', JSON.stringify(await snap(m)))
    await wait(800)
    await shotScene(m, path.join(out, 'pour-3-pouring.png'))
    console.log('倒面糊中', JSON.stringify(await snap(m)))
    await wait(1100)
    await shotScene(m, path.join(out, 'pour-4-back.png'))
    console.log('回正中', JSON.stringify(await snap(m)))
    await wait(1200)
    await shotScene(m, path.join(out, 'pour-5-done.png'))
    const afterPour = await snap(m)
    console.log('入模结束', JSON.stringify(afterPour))
    log.pour = afterPour

    // 任务三：开始烤胚 → 预热 → 开门 → 飞入 → 关门 → 烘烤
    await m.evaluate(() => { getCurrentPages().pop().onBake() })
    await wait(1200 + 300)
    await shotScene(m, path.join(out, 'oven-1-door-open.png'))
    console.log('开门中', JSON.stringify(await snap(m)))
    await wait(700)
    await shotScene(m, path.join(out, 'oven-2-fly.png'))
    console.log('飞入中', JSON.stringify(await snap(m)))
    await wait(1100)
    await shotScene(m, path.join(out, 'oven-3-closed.png'))
    const baking = await snap(m)
    console.log('关门后', JSON.stringify(baking))
    log.baking = baking

    // 烘烤 5s + 出炉
    await wait(5400)
    await shotScene(m, path.join(out, 'oven-4-out-open.png'))
    console.log('出炉开门', JSON.stringify(await snap(m)))
    await wait(800)
    await shotScene(m, path.join(out, 'oven-5-out-fly.png'))
    await wait(1400)
    const cooled = await snap(m)
    console.log('出炉结束', JSON.stringify(cooled))
    log.out = cooled
    await wait(3200)
    const nozzle = await snap(m)
    console.log('冷却后', JSON.stringify(nozzle))
    log.afterCool = nozzle
    await shotScene(m, path.join(out, 'oven-6-nozzle.png'))

    // 任务四 4.1：诊断条（切到第二层夹心后真实触摸一次）
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await wait(1600)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)
    for (let cut = 0; cut < 2; cut++) {
      await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
      for (let i = 0; i < 60; i++) {
        if (await m.evaluate(() => !!getCurrentPages().pop().cutMotion)) break
        await wait(150)
      }
      await wait(4400)
    }
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ spreadProgress: 80, appliedCream: p.data.order.cream })
      p.onPipeDone()
    })
    await wait(1600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ spreadProgress: 85 })
      p.onSpreadDone()
    })
    await wait(1600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const total = (p.data.order.fillings || []).reduce((s, f) => s + (f.count || 0), 0)
      p.fruitCount = total
      p.setData({ fruitCount: total })
      p.onNextLayer()
    })
    await wait(2200)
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
      await wait(30)
    }
    await canvas.touchend({ touches: [], changedTouches: [{ clientX: bx + 30, clientY: by + 20 }] })
    await wait(600)
    const diag = await snap(m)
    console.log('诊断条', diag.debugLine)
    console.log('第二层挤奶油后进度', await m.evaluate(() => getCurrentPages().pop().data.spreadProgress))
    log.diag = diag.debugLine
    await shotPage(m, path.join(out, 'debug-line.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'verify.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
