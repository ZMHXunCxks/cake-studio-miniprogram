// R4 重拍：固定机位对准碗 A，避免阶段切换时相机移动导致裁剪错位
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r2-20261207/evidence/r4-r6-r7')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'yolkMix', stirProgress: 0, subStep: 3, stages: p.buildStagesFor('yolkMix') }, '蛋黄糊')
    })
    await wait(600)
    // 固定机位：俯视碗 A
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const wp = p.bowlA.group.getWorldPosition(new V())
      p.cameraPhase = p.data.phase
      p.cameraMove = null
      p.frameWork(false)
      p.camera.position.set(wp.x + 0.02, wp.y + 0.42, wp.z + 0.30)
      p.camera.lookAt(new V(wp.x, wp.y + 0.02, wp.z))
      p.yaw = p.camera.rotation.y
      p.pitch = p.camera.rotation.x
      p.camera.updateMatrixWorld(true)
      return { bowl: wp.toArray().map(v => +v.toFixed(3)) }
    })
    console.log('机位已固定', JSON.stringify(info))
    await wait(300)
    const stops = [0, 21, 28, 34, 41, 47, 60, 100]
    for (const pr of stops) {
      const st = await m.evaluate((pr) => {
        const pg = getCurrentPages().pop()
        pg.blendYolkBatter(pr)
        const c = pg.bowlA.contents
        return {
          p: pr,
          milkOpacity: c.milk && c.milk.material ? +c.milk.material.opacity.toFixed(3) : null,
          batterOpacity: c.yolkBatter && c.yolkBatter.material ? +c.yolkBatter.material.opacity.toFixed(3) : null,
          fill: c.yolkBatter && c.yolkBatter.userData.fill ? +c.yolkBatter.userData.fill.level.toFixed(4) : null
        }
      }, pr)
      await wait(300)
      await shotScene(m, path.join(out, `r4-fixed-${String(pr).padStart(3, '0')}.png`))
      console.log('R4', pr + '%', JSON.stringify(st))
    }
    console.log('DONE')
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
