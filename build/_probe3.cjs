const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const r = await mp.evaluate(function () {
      const app = getApp()
      const p = getCurrentPages().pop()
      return { version: app.globalData.version, sill: !!p.scene.getObjectByName('door-sill'),
               beams: p.scene.getObjectByName('ceiling-beam-0') ? 1 : 0 }
    })
    console.log(JSON.stringify(r))
  } catch (e) { console.log('FAIL', e && e.message) } finally { await mp.disconnect() }
})()
