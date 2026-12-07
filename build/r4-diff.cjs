// R4 补充取证：像素差分定位桌角楔形归属。node build/r4-diff.cjs
// 同一机位逐一隐藏候选对象，用 gl.readPixels 读楔形区域像素做差分；变化最大者即元凶。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = n => path.join(__dirname, 'r4-' + n)
const write = (n, v) => fs.writeFileSync(out(n), JSON.stringify(v, null, 2))
const wait = ms => new Promise(r => setTimeout(r, ms))

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    const v = await m.evaluate(fn)
    if (v) return v
    await wait(100)
  }
  throw Error('Timeout: ' + label)
}

const POSE = { position: [-0.75, 1.22, 1.05], target: [-1.16, 0.89, 0.47] }
// 画布 1x 坐标下的取证窗口（覆盖桌板左前角与外侧楔形）。
const WINDOW = { x0: 110, x1: 300, y0: 150, y1: 250 }

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { stage: 'R4-pixel-diff', pose: POSE, window: WINDOW, exceptions: [] }
  try {
    m.on('exception', e => report.exceptions.push(e))
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.scene && p.webglRenderer
    }, 'kitchen ready')

    report.buffer = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const gl = p.webglRenderer.getContext()
      return {
        drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
        canvas: [p.width, p.height],
        pixelRatio: p.webglRenderer.getPixelRatio()
      }
    })

    // 场景里所有 Mesh 的名称与包围盒，用于确认桌板本体对象名。
    report.meshes = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V3 = p.camera.position.constructor
      const list = []
      p.scene.traverse(o => {
        if (o.type !== 'Mesh' || !o.geometry || !o.geometry.attributes.position) return
        o.updateMatrixWorld(true)
        const pos = o.geometry.attributes.position
        const min = new V3(Infinity, Infinity, Infinity), max = new V3(-Infinity, -Infinity, -Infinity)
        const step = Math.max(1, Math.floor(pos.count / 300))
        for (let i = 0; i < pos.count; i += step) {
          const v = new V3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
          min.min(v); max.max(v)
        }
        list.push({
          name: o.name || '(unnamed)', parent: o.parent && o.parent.name,
          material: o.material && o.material.type,
          transparent: !!(o.material && o.material.transparent),
          min: min.toArray().map(v => +v.toFixed(3)), max: max.toArray().map(v => +v.toFixed(3))
        })
      })
      return list
    })

    // 渲染 + 读取取证窗口像素；返回 Uint8 数组（保存在页面内供后续差分）。
    async function grab(hidden, key) {
      return m.evaluate(({ pose, hidden, key, win }) => {
        const p = getCurrentPages().pop()
        for (const name of hidden) { const o = p.scene.getObjectByName(name); if (o) o.visible = false }
        p.camera.position.fromArray(pose.position)
        p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
        p.camera.updateMatrixWorld(true)
        p.scene.updateMatrixWorld(true)
        p.contactShadows?.update()
        p.webglRenderer.render(p.scene, p.camera)
        const gl = p.webglRenderer.getContext()
        const ratio = gl.drawingBufferWidth / p.width
        const w = Math.round((win.x1 - win.x0) * ratio), h = Math.round((win.y1 - win.y0) * ratio)
        const x = Math.round(win.x0 * ratio)
        const y = Math.round((p.height - win.y1) * ratio)
        const buf = new Uint8Array(w * h * 4)
        gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf)
        for (const name of hidden) { const o = p.scene.getObjectByName(name); if (o) o.visible = true }
        window.__r4 = window.__r4 || {}
        window.__r4[key] = { w, h, buf }
        return { w, h, mean: (() => { let s = 0; for (let i = 0; i < buf.length; i += 4) s += buf[i] + buf[i + 1] + buf[i + 2]; return +(s / (buf.length / 4 * 3)).toFixed(2) })() }
      }, { pose: POSE, hidden, key, win: WINDOW })
    }

    const base = await grab([], 'base')
    report.baseline = base

    const candidates = ['sun-on-counter', 'sun-patch', 'wall-glow', 'sun-on-floor', 'counter-front-roundover']
    report.diffs = {}
    for (const name of candidates) {
      const cur = await grab([name], 'cur')
      const diff = await m.evaluate(win => {
        const a = window.__r4.base, b = window.__r4.cur
        let changed = 0, sum = 0, max = 0
        let minX = 1e9, maxX = -1, minY = 1e9, maxY = -1
        for (let i = 0; i < a.buf.length; i += 4) {
          const d = Math.abs(a.buf[i] - b.buf[i]) + Math.abs(a.buf[i + 1] - b.buf[i + 1]) + Math.abs(a.buf[i + 2] - b.buf[i + 2])
          if (d > 6) {
            changed++; sum += d; if (d > max) max = d
            const px = (i / 4) % a.w, py = Math.floor(i / 4 / a.w)
            if (px < minX) minX = px; if (px > maxX) maxX = px
            if (py < minY) minY = py; if (py > maxY) maxY = py
          }
        }
        return {
          changedPixels: changed, meanDelta: changed ? +(sum / changed).toFixed(2) : 0, maxDelta: max,
          // readPixels 行序自下而上，换算回画布 1x 坐标便于对照截图。
          bboxCanvas: changed ? {
            x0: +(win.x0 + minX / a.w * (win.x1 - win.x0)).toFixed(1),
            x1: +(win.x0 + maxX / a.w * (win.x1 - win.x0)).toFixed(1),
            y0: +(win.y1 - maxY / a.h * (win.y1 - win.y0)).toFixed(1),
            y1: +(win.y1 - minY / a.h * (win.y1 - win.y0)).toFixed(1)
          } : null
        }
      }, WINDOW)
      report.diffs[name] = { ...diff, windowMean: cur.mean }
      console.log(name, JSON.stringify(report.diffs[name]))
    }

    // 存基线与关键对照图。
    const png = await m.evaluate(pose => {
      const p = getCurrentPages().pop()
      p.camera.position.fromArray(pose.position)
      p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
      p.camera.updateMatrixWorld(true)
      p.contactShadows?.update()
      p.webglRenderer.render(p.scene, p.camera)
      return p.canvas.toDataURL('image/png')
    }, POSE)
    fs.writeFileSync(out('diff-baseline.png'), Buffer.from(png.split(',')[1], 'base64'))
    for (const name of ['sun-patch', 'wall-glow']) {
      const url = await m.evaluate(({ pose, name }) => {
        const p = getCurrentPages().pop()
        const o = p.scene.getObjectByName(name)
        if (o) o.visible = false
        p.camera.position.fromArray(pose.position)
        p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
        p.camera.updateMatrixWorld(true)
        p.contactShadows?.update()
        p.webglRenderer.render(p.scene, p.camera)
        const u = p.canvas.toDataURL('image/png')
        if (o) o.visible = true
        return u
      }, { pose: POSE, name })
      fs.writeFileSync(out('diff-without-' + name + '.png'), Buffer.from(url.split(',')[1], 'base64'))
    }
    report.restored = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return ['sun-on-counter', 'sun-patch', 'wall-glow', 'sun-on-floor', 'counter-front-roundover']
        .map(n => { const o = p.scene.getObjectByName(n); return { name: n, exists: !!o, visible: o ? o.visible : null } })
    })
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    console.error(e.stack)
    process.exitCode = 1
  } finally {
    report.finishedAt = new Date().toISOString()
    write('diff-report.json', report)
    await m.disconnect()
    console.log(JSON.stringify({ error: report.error, exceptions: report.exceptions.length }))
  }
})()
