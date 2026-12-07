// 第三轮探查：切完第二刀进入下一阶段时，镜头/画布是否突变
const path = require('path')
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')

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
    await wait(5400)
    await wait(3600)
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(900)

    // 第一刀
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await wait(4300)
    await settle(m)

    // 装采样器：每 16ms 记录一次
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._probe = []
      const t0 = Date.now()
      p._probeTimer = setInterval(() => {
        const c = p.camera
        p._probe.push({
          t: Date.now() - t0,
          phase: p.data.phase,
          stage: p.data.transitionStage,
          title: p.data.transitionTitle,
          pos: c.position.toArray(),
          quat: c.quaternion.toArray(),
          w: p.width, h: p.height,
          move: !!p.cameraMove,
          cutting: p.data.cutting
        })
      }, 16)
    })

    // 第二刀
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await wait(6500)
    const samples = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      clearInterval(p._probeTimer)
      return p._probe
    })
    console.log('采样数', samples.length)
    // 找突变：相邻采样的位置变化
    let prev = null
    const jumps = []
    for (const s of samples) {
      if (prev) {
        const dp = Math.hypot(s.pos[0] - prev.pos[0], s.pos[1] - prev.pos[1], s.pos[2] - prev.pos[2])
        const dq = Math.hypot(s.quat[0] - prev.quat[0], s.quat[1] - prev.quat[1], s.quat[2] - prev.quat[2], s.quat[3] - prev.quat[3])
        const dw = Math.abs(s.w - prev.w) + Math.abs(s.h - prev.h)
        if (dp > 0.05 || dq > 0.08 || dw > 0.5) {
          jumps.push({ t: s.t, dp: +dp.toFixed(4), dq: +dq.toFixed(4), dw: +dw.toFixed(1), from: prev.phase + '/' + prev.stage, to: s.phase + '/' + s.stage, title: s.title, w: s.w, h: s.h })
        }
      }
      prev = s
    }
    console.log('突变次数', jumps.length)
    jumps.slice(0, 20).forEach(j => console.log(JSON.stringify(j)))
    // 时间线：阶段/舞台变化
    let last = ''
    for (const s of samples) {
      const key = s.phase + '|' + s.stage + '|' + s.title
      if (key !== last) {
        console.log('T+' + s.t + 'ms', key, 'move=' + s.move, 'canvas=' + s.w + 'x' + s.h)
        last = key
      }
    }
    // 镜头移动起止
    const moving = samples.filter(s => s.move)
    if (moving.length) console.log('镜头动画区间', moving[0].t, '→', moving[moving.length - 1].t, '共', moving.length, '帧')
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
