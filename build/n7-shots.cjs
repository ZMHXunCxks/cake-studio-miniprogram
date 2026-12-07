// N7 前后对比图：称料（5 种材料）、货架、油奶乳化、蛋白加糖、预热、震模倒扣
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'n7-20261207')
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
  return name
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup
  const shots = []
  try {
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')

    // 1) 称料：货架上的 5 种原料
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(600)
    shots.push(await shot(m, 'after-1-weigh-shelf'))
    const recipe = await m.evaluate(() => getCurrentPages().pop().data.recipe.map(r => ({ key: r.key, name: r.name, target: r.target, unit: r.unit })))
    fs.writeFileSync(path.join(out, 'recipe.json'), JSON.stringify(recipe, null, 2))

    // 2) 油奶乳化：yolkMix 进度 20%
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ phase: 'yolkMix', subStep: 3, stirProgress: 0, stages: p.buildStagesFor('yolkMix') })
      p.finishPhaseTransition(true)
      p.stirAngle = 0
      p.showEmulsion()
      p.setData({ stirProgress: 20 })
    })
    await wait(500)
    shots.push(await shot(m, 'after-2-emulsify'))

    // 3) 蛋白三次加糖：第二次加完
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.splitSugar()
      p.setData({ phase: 'whip', subStep: 4, stages: p.buildStagesFor('whip') })
      p.finishPhaseTransition(true)
      p.stirAngle = 0
      p.bowlB.contents.whites.visible = true
      p.updateStirVisual(60)
      p.setData({ stirProgress: 60, whipStage: '湿性发泡（提起有弯钩）' })
    })
    await wait(500)
    shots.push(await shot(m, 'after-3-whip-sugar'))

    // 4) 预热提示
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ phase: 'bake', subStep: 5, stages: p.buildStagesFor('bake'), bakeProgress: 0 })
      p.finishPhaseTransition(true)
      p.setData({ preheating: true, tip: '烤箱预热中…升到 150°C 就把模具送进去' })
    })
    await wait(400)
    shots.push(await shot(m, 'after-4-preheat'))

    // 5) 倒扣冷却中
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ preheating: false, phase: 'baking', bakeProgress: 100, cooling: true, tip: '出炉！先震模排气，再倒扣冷却，戚风才不会回缩' })
      p.cake.visible = true; p.sponge.visible = true; p.pan.visible = false
      p.slices.forEach(s => { s.visible = false })
      p.setCakeAppearance(true)
      if (p.cakeHomeY == null) p.cakeHomeY = p.cake.position.y
      p.cake.rotation.z = Math.PI
      p.cake.position.y = p.cakeHomeY + .16
    })
    await wait(500)
    shots.push(await shot(m, 'after-5-invert'))

    fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(shots, null, 2))
    console.log('WROTE', shots.join(', '))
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
