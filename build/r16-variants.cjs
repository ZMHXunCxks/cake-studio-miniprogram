// R16 三角旗布局三方案对比截图：node build/r16-variants.cjs
// 不改源码、不写存档（除内存挂载三角旗外），通过缩放已建好的贴图平面出图。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs')
const out = n => path.join(__dirname, 'r16-variant-' + n + '.png')
const wait = ms => new Promise(r => setTimeout(r, ms))

const VARIANTS = [
  { name: 'A-keep-0.84-y2.38', width: 0.84, centerY: 2.38, note: '保持原挂点，宽度 0.84m，油瓶挡住中心旗' },
  { name: 'B-small-0.49-y2.415', width: 0.4856, centerY: 2.415, note: '旗尖高于油瓶顶，完全无遮挡，旗串偏小' },
  { name: 'C-upper-1.06-y2.65', width: 1.06, centerY: 2.65, note: '挂到上层架板上方，无遮挡，默认机位出画' }
]

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    const v = await m.evaluate(fn)
    if (v) return v
    await wait(100)
  }
  throw Error('Timeout: ' + label)
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup
  const report = { variants: [], exceptions: [] }
  try {
    m.on('exception', e => report.exceptions.push(e))
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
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
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.decorTextures && p.decorTextures.bunting && p.decorGroup.getObjectByName('bunting-flags')
    }, 'bunting ready')

    // 先取默认机位姿态，之后每个方案都手动摆回同一姿态，保证可比。
    const base = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { position: p.camera.position.toArray(), quaternion: p.camera.quaternion.toArray(), fov: p.camera.fov }
    })
    report.defaultPose = base

    for (const v of VARIANTS) {
      const shots = await m.evaluate(({ v, base }) => {
        const p = getCurrentPages().pop()
        const flags = p.decorGroup.getObjectByName('bunting-flags')
        const geo = flags.geometry.parameters
        const height = v.width * 174 / 768
        flags.scale.set(v.width / geo.width, height / geo.height, 1)
        flags.position.set(0, v.centerY, -1.44)
        flags.updateMatrixWorld(true)
        p.scene.updateMatrixWorld(true)
        const grab = pose => {
          if (pose) {
            p.camera.position.fromArray(pose.position)
            p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
          } else {
            p.camera.position.fromArray(base.position)
            p.camera.quaternion.fromArray(base.quaternion)
          }
          p.camera.updateMatrixWorld(true)
          p.contactShadows?.update()
          p.webglRenderer.render(p.scene, p.camera)
          return { png: p.canvas.toDataURL('image/png'), calls: p.webglRenderer.info.render.calls }
        }
        const result = {
          default: grab(null),
          close: grab({ position: [0, v.centerY - 0.08, -0.62], target: [0, v.centerY, -1.44] }),
          shelf: grab({ position: [0, 1.75, 0.1], target: [0, 2.2, -1.44] }),
          bounds: { top: v.centerY + height / 2, bottom: v.centerY - height / 2, height }
        }
        return result
      }, { v, base })
      for (const key of ['default', 'close', 'shelf']) {
        fs.writeFileSync(out(v.name + '-' + key), Buffer.from(shots[key].png.split(',')[1], 'base64'))
      }
      report.variants.push({
        name: v.name, note: v.note, width: v.width, centerY: v.centerY,
        bounds: shots.bounds,
        files: ['default', 'close', 'shelf'].map(k => 'build/r16-variant-' + v.name + '-' + k + '.png')
      })
      console.log('shot', v.name, JSON.stringify(shots.bounds))
    }
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    console.error(e.stack)
    process.exitCode = 1
  } finally {
    if (backup) {
      try { report.storageRestore = await restoreVerificationStorage(m, backup) }
      catch (e) { report.storageRestore = { restored: false, error: e.message }; process.exitCode = 1 }
    }
    fs.writeFileSync(path.join(__dirname, 'r16-variants.json'), JSON.stringify(report, null, 2))
    await m.disconnect()
    console.log(JSON.stringify({ variants: report.variants.length, error: report.error, restore: report.storageRestore }))
  }
})()
