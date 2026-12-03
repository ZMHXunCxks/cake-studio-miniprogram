// M2 交互验证（长按按钮触发倒入）
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
const OUT = 'D:/软件/workb缓存/微信小程序/build'

;(async () => {
  let mp
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
    const kp = await mp.reLaunch('/pages/kitchen/kitchen')
    await kp.waitFor(9000)
    const before = await kp.data()
    console.log('before: phase=', before.phase, 'weight=', before.scaleWeight, 'material=', before.currentMaterial)

    const btn = await kp.$('.op-main')
    if (!btn) throw new Error('找不到「按住倒入」按钮')
    await btn.longpress()
    await kp.waitFor(800)

    const after = await kp.data()
    console.log('after: weight=', after.scaleWeight, 'pouring=', after.pouring)
    await mp.screenshot({ path: path.join(OUT, 'm2-interaction.png') })
    console.log(after.scaleWeight > 0 ? 'PASS 长按倒入生效' : 'WARN 重量未变')
  } catch (e) {
    console.log('FAIL', e && e.message ? e.message : e)
    process.exitCode = 1
  } finally {
    try { if (mp) await mp.disconnect() } catch (e) {}
  }
})()
