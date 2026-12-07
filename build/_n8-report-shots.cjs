// N8 报告图：斜侧视角，能看出「两层胚 + 两层夹心」与「一片裸胚 + 一层夹心」的差别
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'report-20261207')
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(150) }
  throw Error('Timeout: ' + label)
}
async function canvasShot(m, name) {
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
  try {
    await m.reLaunch('/pages/kitchen/preview')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.context }, 'preview ready')
    await wait(600)
    const state = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ environment: false, layer: true })
      p.configureCake()
      p.elevation = 0.42
      p.zoom = 1.15
      p.yaw = 0.35
      p.setData({ viewPreset: '' })
      p.updateCamera()
      const c = p.context
      return {
        slices: c.slices.map(s => s.visible),
        fillings: c.fillings.map(f => f.smooth.visible),
        surfaceHeight: p.surfaceHeight
      }
    })
    console.log('AFTER_STATE', JSON.stringify(state))
    await wait(600)
    await canvasShot(m, 'n8-trial-after')

    const before = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const c = p.context
      // 模拟修复前：只留第一片胚和第一层夹心
      c.slices.forEach((slice, index) => { slice.visible = index === 0 })
      c.fillings.forEach((f, index) => { f.smooth.visible = index === 0; f.ridge.visible = false })
      p.surface = c.fillings[0].smooth
      p.surfaceHeight = c.SLICE_H + .004
      p.updateCamera() // 相机中心随放置面高度下降，单层胚整体变矮更直观
      return { slices: c.slices.map(s => s.visible), fillings: c.fillings.map(f => f.smooth.visible) }
    })
    console.log('BEFORE_STATE', JSON.stringify(before))
    await wait(500)
    await canvasShot(m, 'n8-trial-before')
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
