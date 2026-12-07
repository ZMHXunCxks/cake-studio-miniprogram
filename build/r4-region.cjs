// R4 精确区域差分：锁定桌板左前角楔形归属。node build/r4-region.cjs
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = n => path.join(__dirname, 'r4-' + n)
const wait = ms => new Promise(r => setTimeout(r, ms))

const POSE = { position: [-0.75, 1.22, 1.05], target: [-1.16, 0.89, 0.47] }
// 画布 1x 坐标下的楔形区域（取自 without-roundover 截图中淡色三角形的位置）。
const REGION = { x0: 160, x1: 225, y0: 188, y1: 222 }
// 对照区：桌板中部同一高度的正常桌面，用于判断"淡色"是否只是木纹。
const CONTROL = { x0: 240, x1: 300, y0: 215, y1: 245 }

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { const v = await m.evaluate(fn); if (v) return v; await wait(100) }
  throw Error('Timeout: ' + label)
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { stage: 'R4-region-diff', pose: POSE, region: REGION, control: CONTROL }
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.scene && p.webglRenderer }, 'ready')

    const measure = async hidden => m.evaluate(({ pose, hidden, region, control }) => {
      const p = getCurrentPages().pop()
      for (const n of hidden) { const o = p.scene.getObjectByName(n); if (o) o.visible = false }
      p.camera.position.fromArray(pose.position)
      p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
      p.camera.updateMatrixWorld(true)
      p.scene.updateMatrixWorld(true)
      p.contactShadows?.update()
      p.webglRenderer.render(p.scene, p.camera)
      const gl = p.webglRenderer.getContext()
      const ratio = gl.drawingBufferWidth / p.width
      const read = r => {
        const w = Math.round((r.x1 - r.x0) * ratio), h = Math.round((r.y1 - r.y0) * ratio)
        const buf = new Uint8Array(w * h * 4)
        gl.readPixels(Math.round(r.x0 * ratio), Math.round((p.height - r.y1) * ratio), w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
        let s = 0, s2 = 0, n = 0
        for (let i = 0; i < buf.length; i += 4) { const v = buf[i] + buf[i + 1] + buf[i + 2]; s += v; s2 += v * v; n++ }
        const mean = s / n
        return { mean: +(mean / 3).toFixed(2), sd: +(Math.sqrt(Math.max(0, s2 / n - mean * mean)) / 3).toFixed(2) }
      }
      const result = { region: read(region), control: read(control) }
      for (const n of hidden) { const o = p.scene.getObjectByName(n); if (o) o.visible = true }
      return result
    }, { pose: POSE, hidden, region: REGION, control: CONTROL })

    report.baseline = await measure([])
    const candidates = ['sun-on-counter', 'sun-patch', 'wall-glow', 'sun-on-floor', 'counter-front-roundover']
    report.rows = {}
    for (const name of candidates) {
      const r = await measure([name])
      report.rows[name] = {
        regionMean: r.region.mean, regionDrop: +(report.baseline.region.mean - r.region.mean).toFixed(2),
        controlMean: r.control.mean, controlDrop: +(report.baseline.control.mean - r.control.mean).toFixed(2)
      }
      console.log(name.padEnd(26), JSON.stringify(report.rows[name]))
    }
    // 隐藏全部两个光斑 + 圆角，看楔形是否彻底消失。
    report.rows['sun-on-counter+sun-patch'] = (() => { const r = null; return r })()
    const both = await measure(['sun-on-counter', 'sun-patch'])
    report.rows['sun-on-counter+sun-patch'] = {
      regionMean: both.region.mean, regionDrop: +(report.baseline.region.mean - both.region.mean).toFixed(2),
      controlMean: both.control.mean, controlDrop: +(report.baseline.control.mean - both.control.mean).toFixed(2)
    }
    console.log('sun-on-counter+sun-patch'.padEnd(26), JSON.stringify(report.rows['sun-on-counter+sun-patch']))
    console.log('baseline', JSON.stringify(report.baseline))
  } catch (e) {
    report.error = { message: e.message }
    console.error(e.stack); process.exitCode = 1
  } finally {
    fs.writeFileSync(out('region-report.json'), JSON.stringify(report, null, 2))
    await m.disconnect()
  }
})()
