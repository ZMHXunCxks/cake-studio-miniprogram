// N5 场景定位：抓各挤花阶段的真实画面，与用户截图比对，找出穿模发生的阶段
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
  return name + '.png'
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup
  const log = []
  try {
    m.on('exception', e => log.push('EXC ' + e))
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.bag && p.kitchenAssets }, 'ready')

    // 探针：袋身最低点 vs 顶面高度
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.bag.position.constructor
      const tmp = new V()
      p._n5 = {
        lowest() {
          p.scene.updateMatrixWorld(true)
          let minY = Infinity, at = null
          p.bag.traverse(o => {
            if (!o.isMesh) return
            const pos = o.geometry.attributes.position
            for (let i = 0; i < pos.count; i++) {
              tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
              if (tmp.y < minY) { minY = tmp.y; at = [tmp.x, tmp.y, tmp.z] }
            }
          })
          return { minY, at }
        }
      }
    })

    // ---- A. pipe 阶段：抓 squeeze 中段 ----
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
    // 冻结动画时钟到 squeeze 中段，抓一帧
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const v = p.bag.position.clone().set(0, .153, .09)
      p.cake.localToWorld(v); v.project(p.camera)
      const sx = (v.x * .5 + .5) * p.width, sy = (-v.y * .5 + .5) * p.height
      p.finishingTouch({ x: sx, y: sy })
    })
    await wait(120)
    // 把时钟拨到 squeeze 中段（elapsed≈450ms）
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.pipeMotion) { p.pipeMotion.start = Date.now() - 450; p.advanceRosette(Date.now()) }
      p._n5Frozen = true
    })
    await wait(200)
    log.push('pipe-squeeze ' + JSON.stringify(await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { lowest: p._n5.lowest(), bagPos: p.bag.position.toArray(), rosette: p.pipeMotion ? p.pipeMotion.rosette.getWorldPosition(p.bag.position.clone()).toArray() : null }
    })))
    await shot(m, 'A-pipe-squeeze')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.resetRosetteMotion(false) })

    // ---- B. coatPipe 顶面涂抹 ----
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true)
      p.checkpoint = { phase: 'coatPipe', recipe: p.data.recipe, order: p.data.order,
        creamLayers: { fill1: 'white', fill2: 'white' }, fruitLayers: [{}, {}] }
      await p.restoreCheckpoint(); await p.initAssembly()
      p.finishPhaseTransition(true)
      p.setData({ phase: 'coatPipe', stages: p.buildStagesFor('coatPipe'), layerBusy: false, viewMode: false })
      p.finishPhaseTransition(true); p.frameWork(false)
    })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.bag.position.constructor
      const v = new V()
      p.cake.getWorldPosition(v)
      const top = v.clone(); top.y += .153
      const target = top.clone().add(new V(.05, 0, .06))
      target.project(p.camera)
      const sx = (target.x * .5 + .5) * p.width, sy = (-target.y * .5 + .5) * p.height
      p.assemblyTouch({ x: sx, y: sy }) || p.assemblyTouchStart?.({ touches: [{ x: sx, y: sy }] })
      p.gesture = { kind: 'paint' }
      p.creamStroke = { start: Date.now() - 300, lastPaint: Date.now(), point: top.clone().add(new V(.05, 0, .06)), normal: new V(0, 1, 0), release: null }
      p.advanceCreamStroke(Date.now())
    })
    await wait(250)
    log.push('coat-top ' + JSON.stringify(await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { lowest: p._n5.lowest(), bagPos: p.bag.position.toArray(), bagVisible: p.bag.visible }
    })))
    await shot(m, 'B-coat-top')

    // ---- C. coatPipe 侧面涂抹 ----
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.bag.position.constructor
      const c = new V(); p.cake.getWorldPosition(c)
      const side = c.clone().add(new V(.157, .07, 0))
      p.creamStroke = { start: Date.now() - 300, lastPaint: Date.now(), point: side, normal: new V(1, 0, 0), release: null }
      p.gesture = { kind: 'paint' }
      p.advanceCreamStroke(Date.now())
    })
    await wait(250)
    log.push('coat-side ' + JSON.stringify(await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { lowest: p._n5.lowest(), bagPos: p.bag.position.toArray(), bagVisible: p.bag.visible }
    })))
    await shot(m, 'C-coat-side')

    fs.writeFileSync(path.join(out, 'scene-probe.json'), JSON.stringify(log, null, 2))
    console.log(log.join('\n'))
  } catch (e) {
    console.log('ERROR', e.message)
    fs.writeFileSync(path.join(out, 'scene-probe.json'), JSON.stringify({ error: e.message, log }, null, 2))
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
