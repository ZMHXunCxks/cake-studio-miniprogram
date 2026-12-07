// 用 CDP 高倍截图：node build/_shot-hires.cjs <out.png> [scale]
const path = require('path')
const fs = require('fs')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))

const out = path.join(__dirname, process.argv[2] || 'hires.png')
const scale = Number(process.argv[3] || 3)

;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await mp.CDP().enable()
    const width = 390
    const height = 844
    const res = await mp.CDP().sendCommand('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width, height, scale }
    })
    fs.writeFileSync(out, Buffer.from(res.data, 'base64'))
    console.log('hires', width, height, 'x', scale, '->', out)
  } catch (e) {
    console.log('FAIL', e && e.message)
    process.exitCode = 1
  } finally {
    await mp.disconnect()
  }
})()
