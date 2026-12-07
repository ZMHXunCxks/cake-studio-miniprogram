// 同一机位下开关门槛，输出 A/B 两张，用于确认门槛是否真的生效
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const page = await mp.currentPage()
    const set = async (visible) => {
      await mp.evaluate(function (v) {
        const p = getCurrentPages().pop()
        const s = p.scene.getObjectByName('door-sill')
        if (s) s.visible = v
        return !!s
      }, visible)
      await new Promise(r => setTimeout(r, 700))
    }
    await set(false); await mp.screenshot({ path: path.join(__dirname, 'sill-off.png') })
    await set(true); await mp.screenshot({ path: path.join(__dirname, 'sill-on.png') })
    console.log('done')
  } catch (e) { console.log('FAIL', e && e.message) } finally { await mp.disconnect() }
})()
