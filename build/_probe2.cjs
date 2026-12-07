const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const r = await mp.evaluate(function () {
      const p = getCurrentPages().pop()
      const names = []
      if (p.scene) p.scene.traverse(o => { if (o.name) names.push(o.name) })
      return { hasSill: !!p.scene.getObjectByName('door-sill'), names: names.slice(0, 60) }
    })
    console.log(JSON.stringify(r).slice(0, 900))
  } catch (e) { console.log('FAIL', e && e.message) } finally { await mp.disconnect() }
})()
