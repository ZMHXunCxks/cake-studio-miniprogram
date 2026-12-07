// N7 倒扣画面取证：走真实 finishBake → playCoolDown，在震模与倒扣静置两处各截一张
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
const out = path.join(__dirname, 'n7-20261207')

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await wait(3500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false)
      p.setData({ phase: 'baking', bakeProgress: 100 })
      p.finishBake()
    })
    const grab = async (name) => {
      const res = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.contactShadows?.update()
        p.webglRenderer.render(p.scene, p.camera)
        return {
          url: p.canvas.toDataURL('image/png'),
          rotZ: +p.cake.rotation.z.toFixed(3), y: +p.cake.position.y.toFixed(3),
          panVisible: p.pan.visible, phase: p.data.phase, cooling: p.data.cooling, tip: p.data.tip
        }
      })
      fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(res.url.split(',')[1], 'base64'))
      console.log(name, JSON.stringify({ rotZ: res.rotZ, y: res.y, panVisible: res.panVisible, phase: res.phase, cooling: res.cooling }))
    }
    await wait(300)
    await grab('after-5a-shake')
    await wait(1200)
    await grab('after-5-invert')
    await wait(2200)
    await grab('after-5b-demold')
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
