// R3 修复后近景截图：把相机设到与 r3 取证一致的 closeView 姿态
// 用法: node build/_r3-after-shot.cjs <out.png>
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
const out = path.join(__dirname, process.argv[2] || 'r3-after-left.png')

;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const page = await mp.currentPage()
    const res = await mp.evaluate(() => {
      const p = getCurrentPages().pop()
      if (typeof p.yaw !== 'number' || typeof p.pitch !== 'number') return { ok: false, reason: 'no yaw/pitch' }
      p.yaw = 0.965382862078842      // 与 r3 取证 closeView 一致
      p.pitch = -0.45573913748981704
      if (typeof p.applyCameraPose === 'function') p.applyCameraPose()
      else if (typeof p.updateCamera === 'function') p.updateCamera()
      else if (typeof p.renderScene === 'function') p.renderScene()
      return { ok: true, yaw: Number(p.yaw.toFixed(4)), pitch: Number(p.pitch.toFixed(4)) }
    })
    console.log('pose', JSON.stringify(res))
    await new Promise(r => setTimeout(r, 1200))
    await mp.screenshot({ path: out })
    console.log('shot', out)
  } catch (e) {
    console.log('FAIL', e && e.message)
    process.exitCode = 1
  } finally {
    await mp.disconnect()
  }
})()
