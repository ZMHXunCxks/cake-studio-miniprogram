// 用 dragCamera 转视角后截图：node build/_view-shot.cjs <dx> <dy> <out.png>
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))

const dx = Number(process.argv[2] || 0)
const dy = Number(process.argv[3] || 0)
const out = path.join(__dirname, process.argv[4] || 'view.png')

;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const page = await mp.currentPage()
    const res = await mp.evaluate(function (dx, dy) {
      const p = getCurrentPages().pop()
      p.dragCamera(dx, dy)
      return { yaw: Number(p.yaw.toFixed(3)), pitch: Number(p.pitch.toFixed(3)) }
    }, dx, dy)
    console.log('camera', JSON.stringify(res))
    await new Promise(r => setTimeout(r, 900))
    await mp.screenshot({ path: out })
    console.log('shot', out)
  } catch (e) {
    console.log('FAIL', e && e.message)
    process.exitCode = 1
  } finally {
    await mp.disconnect()
  }
})()
