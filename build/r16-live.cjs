// R16 三角旗贴图取证：node build/r16-live.cjs
// 备份当次真实存档 → 内存挂载已购三角旗（不购买）→ 近景/默认机位截图 → 恢复存档。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs')
const root = path.resolve(__dirname, '..')
const out = n => path.join(__dirname, 'r16-' + n)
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

// 指定机位渲染一帧并取画布像素；不改相机限位常量，也不写存档。
async function shot(m, name, pose) {
  const r = await m.evaluate(pose => {
    const p = getCurrentPages().pop()
    if (pose) {
      p.camera.position.fromArray(pose.position)
      p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
      p.camera.updateMatrixWorld(true)
    }
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    return {
      png: p.canvas.toDataURL('image/png'),
      drawCalls: p.webglRenderer.info.render.calls,
      triangles: p.webglRenderer.info.render.triangles,
      camera: p.camera.position.toArray()
    }
  }, pose || null)
  fs.writeFileSync(out(name + '.png'), Buffer.from(r.png.split(',')[1], 'base64'))
  delete r.png
  return { ...r, file: 'build/r16-' + name + '.png' }
}

;(async () => {
  const report = { startedAt: new Date().toISOString(), checks: [], exceptions: [], shots: [] }
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup
  const check = (name, pass, data) => {
    report.checks.push({ name, pass: !!pass, data })
    console.log((pass ? 'PASS  ' : 'FAIL  ') + name)
    if (!pass) throw Error(name)
  }
  try {
    m.on('exception', e => report.exceptions.push(e))
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
    write('storage-before.json', backup)
    report.device = await m.systemInfo()

    // 内存挂载：仅在本次取证期间把三角旗标为已购并开启，不扣金币、不改商品键。
    await m.evaluate(() => {
      const app = getApp(), save = app.globalData.save
      app.globalData.save = {
        ...save,
        owned: [...new Set([...(save.owned || []), 'bunting'])],
        envOn: { ...save.envOn, bunting: true }
      }
      wx.setStorageSync('cake_studio_save_v1', JSON.stringify(app.globalData.save))
    })
    await m.reLaunch('/pages/kitchen/kitchen')
    const page = await m.currentPage()
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.decorTextures && p.decorTextures.bunting && p.decorGroup.getObjectByName('bunting')
    }, 'bunting ready')

    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const group = p.decorGroup.getObjectByName('bunting')
      const flags = group.getObjectByName('bunting-flags')
      const geo = flags.geometry.parameters
      const map = flags.material.map
      return {
        children: group.children.map(o => o.name || o.type),
        flagsSize: [geo.width, geo.height],
        flagsPosition: flags.position.toArray(),
        mapSize: [map.image.width, map.image.height],
        mapFormat: map.format,
        colorSpace: map.colorSpace,
        transparent: flags.material.transparent,
        depthWrite: flags.material.depthWrite,
        alphaSamples: (() => {
          const data = map.image.data, total = data.length / 4
          let clear = 0, solid = 0
          for (let i = 3; i < data.length; i += 4) { if (data[i] === 0) clear++; else if (data[i] > 200) solid++ }
          return { clearRatio: +(clear / total).toFixed(4), solidRatio: +(solid / total).toFixed(4) }
        })(),
        rowProfile: (() => {
          // 旗是倒三角：最宽处靠近绳子，绳在贴图顶部。翻转正确时不透明像素最多的行落在高行号侧。
          const data = map.image.data, w = map.image.width, h = map.image.height
          const counts = []
          for (let y = 0; y < h; y++) {
            let n = 0
            for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 40) n++
            counts.push(n)
          }
          let peak = 0
          for (let y = 1; y < h; y++) if (counts[y] > counts[peak]) peak = y
          return { height: h, peakRow: peak, peakCount: counts[peak], peakRatio: +(peak / (h - 1)).toFixed(4) }
        })()
      }
    })
    check('三角旗改为单张贴图平面（不再有 9 个锥体）', info.children.length === 1 && info.children[0] === 'bunting-flags', info.children)
    check('平面宽高比等于贴图 768:174（无拉伸）', Math.abs(info.flagsSize[0] / info.flagsSize[1] - 768 / 174) < 1e-6, info.flagsSize)
    check('挂点保持在 (0, 2.38, -1.44)', JSON.stringify(info.flagsPosition) === JSON.stringify([0, 2.38, -1.44]), info.flagsPosition)
    check('贴图为 768×174 RGBA 且带 sRGB 色彩空间', info.mapSize[0] === 768 && info.mapSize[1] === 174 && info.colorSpace === 'srgb', { size: info.mapSize, colorSpace: info.colorSpace })
    check('贴图透明通道有效（透明区占比 > 60%）', info.alphaSamples.clearRatio > 0.6 && info.alphaSamples.solidRatio > 0.05, info.alphaSamples)
    check('行序翻转正确：旗身最宽行落在绳所在的高行号侧', info.rowProfile.peakRatio > 0.5, info.rowProfile)
    report.flags = info

    // 近景：贴近后墙正对旗串。
    report.shots.push(await shot(m, 'close-flags', { position: [0, 2.3, -0.62], target: [0, 2.38, -1.44] }))
    report.shots.push(await shot(m, 'close-flags-left', { position: [-0.5, 2.25, -0.72], target: [-0.12, 2.38, -1.44] }))
    report.shots.push(await shot(m, 'close-flags-right', { position: [0.5, 2.25, -0.72], target: [0.12, 2.38, -1.44] }))
    // 货架关系：看到旗串与四件货品、上层架板的相对位置。
    report.shots.push(await shot(m, 'shelf-relation', { position: [0, 1.75, 0.1], target: [0, 2.2, -1.44] }))
    // 全局中间机位（与 R15 同机位，便于对照）。
    report.shots.push(await shot(m, 'middle-view', { position: [0, 1.45, 0.8], target: [0, 1.4, -1.44] }))
    check('近景绘制调用不超过 100', report.shots.every(s => s.drawCalls <= 100), report.shots.map(s => s.drawCalls))

    // 重进后取默认机位，确认旗串在默认视角的可见情况。
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.decorTextures && p.decorTextures.bunting
    }, 'reload ready')
    report.shots.push(await shot(m, 'default-view'))
    const defaultCalls = report.shots[report.shots.length - 1].drawCalls
    check('默认视角绘制调用不超过 100', defaultCalls <= 100, defaultCalls)
    report.defaultDrawCalls = defaultCalls
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    console.error(e.stack)
    process.exitCode = 1
  } finally {
    if (backup) {
      try { report.storageRestore = await restoreVerificationStorage(m, backup) }
      catch (e) { report.storageRestore = { restored: false, error: e.message }; process.exitCode = 1 }
    }
    report.finishedAt = new Date().toISOString()
    write('live.json', report)
    await m.disconnect()
    console.log(JSON.stringify({
      passed: report.checks.filter(c => c.pass).length,
      total: report.checks.length,
      error: report.error,
      restore: report.storageRestore,
      exceptions: report.exceptions.length
    }))
  }
})()
