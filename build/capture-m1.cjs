// M1 截图：进厨房，记录 ready/error 并截图到 m1-kitchen.png
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
const OUT = 'D:/软件/workb缓存/微信小程序/build'

;(async () => {
  let mp
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
    const kp = await mp.reLaunch('/pages/kitchen/kitchen')
    await kp.waitFor(10000)
    const d = await kp.data()
    console.log('ready=', d.ready, '| error=', d.error, '| phase=', d.phase)
    await mp.screenshot({ path: path.join(OUT, process.argv[2] || 'm1-kitchen.png') })
    console.log('shot ok')
  } catch (e) {
    console.log('FAIL', e && e.message ? e.message : e)
    process.exitCode = 1
  } finally {
    try { if (mp) await mp.disconnect() } catch (e) {}
  }
})()
