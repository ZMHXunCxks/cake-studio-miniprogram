// 第三轮验证 8：装花嘴阶段镜头转向裱花袋/花嘴（机位不动、不放大）
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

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
    const before = await m.evaluate(() => { const p = getCurrentPages().pop(); return { phase: p.data.phase } })
    console.log('烘烤后阶段', JSON.stringify(before))
    await wait(1800)
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const bag = p.getScreenCenter(p.bag)
      const nozzle = p.getScreenCenter(p.nozzle)
      return {
        phase: p.data.phase,
        cameraPos: p.camera.position.toArray().map(v => +v.toFixed(4)),
        cameraHome: p.cameraHome.toArray().map(v => +v.toFixed(4)),
        yaw: +p.yaw.toFixed(4), pitch: +p.pitch.toFixed(4),
        baseYaw: +p.baseYaw.toFixed(4), basePitch: +p.basePitch.toFixed(4),
        bagScreen: { x: Math.round(bag.x), y: Math.round(bag.y) },
        nozzleScreen: { x: Math.round(nozzle.x), y: Math.round(nozzle.y) },
        canvas: { w: Math.round(p.width), h: Math.round(p.height) },
        workOrbit: !!p.workOrbit
      }
    })
    console.log('装花嘴镜头', JSON.stringify(info))
    await shotScene(m, path.join(out, 'nozzle-look.png'))
    await shotPage(m, path.join(out, 'nozzle-look-page.png'))
    // 点「放入花嘴」，看对位动画是否在画面里
    await m.evaluate(() => { getCurrentPages().pop().onNozzlePlace() })
    await wait(1200)
    const during = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const nozzle = p.getScreenCenter(p.nozzle)
      return { phase: p.data.phase, nozzleScreen: { x: Math.round(nozzle.x), y: Math.round(nozzle.y) }, error: p.lastRenderError || null }
    })
    console.log('放入花嘴后', JSON.stringify(during))
    await shotScene(m, path.join(out, 'nozzle-place-anim.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
