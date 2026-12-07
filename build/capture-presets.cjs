// 验证工序视角：切 wide/front/top 三个预设各截一张
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
const OUT = 'D:/软件/workb缓存/微信小程序/build'

;(async () => {
  let mp
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
    const kp = await mp.reLaunch('/pages/kitchen/kitchen')
    await kp.waitFor(12000)
    const d = await kp.data()
    console.log('ready=', d.ready, '| phase=', d.phase)

    for (const preset of ['wide', 'front', 'top']) {
      try {
        await kp.callMethod('setViewPreset', preset)
      } catch (e) {
        console.log('callMethod fail', preset, e.message)
      }
      await new Promise(r => setTimeout(r, 900))
      await mp.screenshot({ path: path.join(OUT, 'view-' + preset + '.png') })
      console.log('shot', preset)
    }
  } catch (e) {
    console.log('FAIL', e && e.message ? e.message : e)
    process.exitCode = 1
  } finally {
    try { if (mp) await mp.disconnect() } catch (e) {}
  }
})()
