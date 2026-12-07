// N5 前后对比图：同一「袋位压低」场景，分别在无保险 / 有保险下截图
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'n5-20261207')
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(120) }
  throw Error('Timeout: ' + label)
}
async function shot(m, name) {
  const png = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    return p.canvas.toDataURL('image/png')
  })
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(png.split(',')[1], 'base64'))
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup
  try {
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.bag && p.kitchenAssets }, 'ready')
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true)
      p.checkpoint = { phase: 'pipe', recipe: p.data.recipe, order: { ...p.data.order, rosettes: 8 },
        creamLayers: { fill1: 'white', fill2: 'white', coat: 'white' }, fruitLayers: [{}, {}] }
      await p.restoreCheckpoint(); await p.initAssembly()
      p.finishPhaseTransition(true)
      p.setData({ phase: 'pipe', stages: p.buildStagesFor('pipe'), rosetteCount: 0, pipeBusy: false, layerBusy: false, viewMode: false })
      p.finishPhaseTransition(true); p.frameWork(false)
    })
    await wait(500)
    // 放一朵花，让 rosette 落点确定
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const v = p.bag.position.clone().set(-.02, .153, .09)
      p.cake.localToWorld(v); v.project(p.camera)
      p.finishingTouch({ x: (v.x * .5 + .5) * p.width, y: (-v.y * .5 + .5) * p.height })
    })
    await wait(150)
    // 冻结到 squeeze 中段，并把袋位人为压低 2.4cm（构造用户截图里的穿插姿态）
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (!p.pipeMotion) return { ok: false }
      p.pipeMotion.start = Date.now() - 450
      p.advanceRosette(Date.now())
      // 记录当前（保险生效后）袋位，再算出"无保险"时的袋位
      p._n5Guarded = p.bag.position.clone()
      return { ok: true, guarded: p.bag.position.toArray() }
    })
    if (!info.ok) throw Error('no pipe motion')
    await wait(200)
    await shot(m, 'after-guarded')

    // 冻结动画时钟，避免保险在渲染循环里把袋子抬回去
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._n5Advance = p.advanceRosette
      p.advanceRosette = function () {}
      if (p.renderLoop) p._n5Loop = p.renderLoop
    })

    // 模拟修复前：把袋位压到表面以下（等价于没有保险）
    const before = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.bag.position.constructor
      const point = p.pipeMotion.rosette.getWorldPosition(new V())
      const dir = new V(.18, -1, -.26).normalize()
      const pos = point.clone().addScaledVector(dir, -.016)
      pos.y += .002 + .017 * .51      // grow≈0.51（elapsed 450ms）
      pos.y -= .024                   // 人为压低 2.4cm
      p.bag.position.copy(pos)
      p.bag.quaternion.setFromUnitVectors(new V(-1, 0, 0), dir)
      p.bag.visible = true
      return { point: point.toArray(), bag: pos.toArray() }
    })
    await wait(250)
    await shot(m, 'before-unguarded')

    fs.writeFileSync(path.join(out, 'compare.json'), JSON.stringify({ guarded: info.guarded, unguarded: before }, null, 2))
    console.log('WROTE before-unguarded.png / after-guarded.png')
  } catch (e) {
    console.log('ERROR', e.message)
  } finally {
    if (backup) {
      await m.evaluate((b) => {
        for (const k of Object.keys(b.storage)) wx.setStorageSync(k, b.storage[k])
        getApp().globalData.save = b.globalSave
      }, backup)
      const after = await m.evaluate(() => ({
        storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
        globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
      }))
      console.log('STORAGE_RESTORED', JSON.stringify(after) === JSON.stringify(backup))
    }
    await m.disconnect()
  }
})()
