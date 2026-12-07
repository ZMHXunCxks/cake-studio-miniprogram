// 只读诊断：设置 elevation 后读回相机位置与视角，判断是否被覆盖
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/preview')
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => { const p = getCurrentPages().pop(); return !!(p.data.ready && p.context) })
      if (ok) break
      await wait(300)
    }
    await wait(600)
    const r = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ environment: false, layer: true })
      p.configureCake()
      p.elevation = 0.42; p.zoom = 1.15; p.yaw = 0.35
      p.setData({ viewPreset: '' })
      p.updateCamera()
      const pos1 = p.camera.position.toArray().map(n => +n.toFixed(3))
      const el1 = p.elevation
      const env = p.data.environment
      const surf = p.surfaceHeight
      return { pos1, el1, env, surf, aspect: p.camera.aspect, fit: Math.max(1, .82 / p.camera.aspect) }
    })
    console.log('SET', JSON.stringify(r))
    await wait(800)
    const r2 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { pos2: p.camera.position.toArray().map(n => +n.toFixed(3)), el2: p.elevation, yaw: p.yaw, zoom: p.zoom, env: p.data.environment, preset: p.data.viewPreset }
    })
    console.log('LATER', JSON.stringify(r2))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
