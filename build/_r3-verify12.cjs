// 第三轮验证 12：去掉全屏过渡页后，换步骤只剩「镜头平滑移动 + 画布尺寸平滑变化」，不再跳变
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')
const log = {}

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
    await wait(1800)
    await m.evaluate(() => { getCurrentPages().pop().startBaking() })
    await wait(5200 + 3800)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await wait(1800)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)

    // 第一刀
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      if (await m.evaluate(() => !!getCurrentPages().pop().cutMotion)) break
      await wait(150)
    }
    await wait(4600)

    // 第二刀：开采样器（画布元素实际显示尺寸 + 镜头位置 + 阶段），再下刀
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._probe = []
      const t0 = Date.now()
      p._probeTimer = setInterval(() => {
        wx.createSelectorQuery().in(p).select('#glcanvas').boundingClientRect().exec(r => {
          const rect = r && r[0]
          p._probe.push({
            t: Date.now() - t0,
            h: rect ? +rect.height.toFixed(1) : null,
            phase: p.data.phase,
            cam: p.camera.position.toArray().map(v => +v.toFixed(3)),
            title: p.data.transitionTitle === undefined ? 'undefined' : p.data.transitionTitle,
            paused: !!p.data.renderPaused,
            err: p.lastRenderError || null
          })
        })
      }, 30)
    })
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      if (await m.evaluate(() => !!getCurrentPages().pop().cutMotion)) break
      await wait(150)
    }
    // 等到阶段切到 fill1Pipe（过渡开始）
    for (let i = 0; i < 80; i++) {
      if (await m.evaluate(() => getCurrentPages().pop().data.phase === 'fill1Pipe')) break
      await wait(100)
    }
    await wait(160)
    await shotPage(m, path.join(out, 'no-card-mid.png'))
    await wait(2200)
    await shotPage(m, path.join(out, 'no-card-after.png'))

    const samples = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      clearInterval(p._probeTimer)
      return p._probe
    })
    const cards = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return new Promise(resolve => {
        wx.createSelectorQuery().in(p).select('.phase-bridge').boundingClientRect().exec(r => resolve(r && r[0] ? 1 : 0))
      })
    })
    const state = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        phase: p.data.phase,
        title: p.data.transitionTitle === undefined ? 'undefined' : p.data.transitionTitle,
        cover: p.data.transitionCover === undefined ? 'undefined' : p.data.transitionCover,
        error: p.lastRenderError || null,
        renderPaused: !!p.data.renderPaused,
        rendererH: p.height
      }
    })

    // 画布高度变化：中间值数量、单次最大跳变
    const hs = samples.filter(s => s.h != null).map(s => s.h)
    const distinct = [...new Set(hs)]
    let maxStep = 0
    let changeAt = null
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].h == null || samples[i - 1].h == null) continue
      const d = Math.abs(samples[i].h - samples[i - 1].h)
      if (d > maxStep) maxStep = d
      if (d > 0.5 && changeAt == null) changeAt = samples[i].t
    }
    // 镜头：单次采样最大位移
    let maxCam = 0
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1].cam, b = samples[i].cam
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      if (d > maxCam) maxCam = d
    }
    const firstChange = samples.find((s, i) => i > 0 && samples[i - 1].h != null && Math.abs(s.h - samples[i - 1].h) > 0.5)
    const heightSeries = samples.filter(s => s.h != null && firstChange && s.t >= firstChange.t - 60 && s.t <= firstChange.t + 500).map(s => ({ t: s.t, h: s.h }))

    console.log('阶段', state.phase, '| 卡片节点数', cards, '| transitionTitle', state.title, '| cover', state.cover)
    console.log('画布高度：不同取值', distinct.length, '个 →', distinct.join(','))
    console.log('单次采样最大高度变化', +maxStep.toFixed(1), 'px；变化起点 t=', changeAt)
    console.log('变化前后 500ms 采样', JSON.stringify(heightSeries))
    console.log('镜头单次采样最大位移', +maxCam.toFixed(4), 'm')
    console.log('结束状态', JSON.stringify(state))
    log.state = state
    log.cards = cards
    log.distinctHeights = distinct
    log.maxHeightStep = +maxStep.toFixed(1)
    log.heightSeries = heightSeries
    log.maxCamStep = +maxCam.toFixed(4)

    // 延后回调仍可用
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.finishPhaseTransition(true)
      p.setData({ phase: 'fill1Spread' })
      p.advancePhase({ phase: 'fill1Fruit', stages: p.buildStagesFor('fill1Fruit') }, '组装')
      p._afterRan = false
      p.afterTransition(() => { p._afterRan = true })
    })
    const during = await m.evaluate(() => !!getCurrentPages().pop()._afterRan)
    await wait(2000)
    const after = await m.evaluate(() => !!getCurrentPages().pop()._afterRan)
    console.log('延后回调 过渡中=', during, '过渡后=', after)
    log.afterTransition = { during, after }
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.writeFileSync(path.join(out, 'log12.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
