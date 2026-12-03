// M0 回退基线截图：连接开发者工具，进首页与厨房，记录 ready/error 并截图
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))

const OUT = 'D:/软件/workb缓存/微信小程序/build'

;(async () => {
  let mp
  try {
    mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
    console.log('connected')

    const home = await mp.reLaunch('/pages/home/home')
    await home.waitFor(2000)
    await mp.screenshot({ path: path.join(OUT, 'm0-home.png') })
    console.log('home shot ok')

    const kp = await mp.navigateTo('/pages/kitchen/kitchen')
    await kp.waitFor(8000)
    const d = await kp.data()
    console.log('ready=', d.ready, 'error=', d.error, 'phase=', d.phase, 'isDevtools=', d.isDevtools)
    await mp.screenshot({ path: path.join(OUT, 'm0-kitchen.png') })
    console.log('kitchen shot ok')
  } catch (e) {
    console.log('FAIL', e && e.message ? e.message : e)
    process.exitCode = 1
  } finally {
    try { if (mp) await mp.disconnect() } catch (e) {}
  }
})()
