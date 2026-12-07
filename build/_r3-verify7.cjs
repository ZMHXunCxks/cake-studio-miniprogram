// 第三轮验证 7：备料称料镜头转向秤上的碗（机位不动、不放大）
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(2600)
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const bowl = p.bowlA.group.getWorldPosition(new p.camera.position.constructor())
      const center = p.getScreenCenter(p.bowlA.group)
      const n = bowl.clone().project(p.camera)
      return {
        phase: p.data.phase,
        cameraPos: p.camera.position.toArray().map(v => +v.toFixed(4)),
        cameraHome: p.cameraHome.toArray().map(v => +v.toFixed(4)),
        yaw: +p.yaw.toFixed(4), pitch: +p.pitch.toFixed(4),
        baseYaw: +p.baseYaw.toFixed(4), basePitch: +p.basePitch.toFixed(4),
        bowlScreen: { x: Math.round(center.x), y: Math.round(center.y) },
        bowlNdc: { x: +n.x.toFixed(3), y: +n.y.toFixed(3) },
        canvas: { w: Math.round(p.width), h: Math.round(p.height) },
        workOrbit: !!p.workOrbit
      }
    })
    console.log('备料镜头', JSON.stringify(info))
    await shotScene(m, path.join(out, 'weigh-look-bowl.png'))
    await shotPage(m, path.join(out, 'weigh-look-bowl-page.png'))
    // 倒料时是否仍看得到碗
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onPourStart && p.onPourStart() })
    await wait(1200)
    await shotScene(m, path.join(out, 'weigh-pouring.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
