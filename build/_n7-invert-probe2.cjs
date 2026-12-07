// 探针：倒扣姿态下 sponge / cake 的世界位置与父子关系
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await wait(3500)
    const read = () => m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.scene.updateMatrixWorld(true)
      const V = p.cake.position.constructor
      const wp = o => o.getWorldPosition(new V()).toArray().map(v => +v.toFixed(3))
      const out = { cakeWorld: wp(p.cake), cakeLocalY: +p.cake.position.y.toFixed(3), rotZ: +p.cake.rotation.z.toFixed(3) }
      out.spongeWorld = wp(p.sponge)
      out.spongeParentIsCake = p.sponge.parent === p.cake
      out.spongeParentType = p.sponge.parent && p.sponge.parent.type
      out.spongeParentName = p.sponge.parent && p.sponge.parent.name
      out.spongeLocalPos = p.sponge.position.toArray().map(v => +v.toFixed(3))
      out.spongeLocalScale = p.sponge.scale.toArray().map(v => +v.toFixed(3))
      const box = p.outer.top.smooth.geometry.boundingBox
      out.spongeGeoBox = p.sponge.geometry.boundingBox
        ? { min: p.sponge.geometry.boundingBox.min.toArray().map(v => +v.toFixed(3)), max: p.sponge.geometry.boundingBox.max.toArray().map(v => +v.toFixed(3)) }
        : null
      return out
    })
    console.log('BEFORE', JSON.stringify(await read()))
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.cake.visible = true; p.sponge.visible = true; p.pan.visible = false
      p.slices.forEach(s => { s.visible = false })
      p.setCakeAppearance(true)
      if (p.cakeHomeY == null) p.cakeHomeY = p.cake.position.y
      p.cake.rotation.z = Math.PI
      p.cake.position.y = p.cakeHomeY + .16
    })
    await wait(400)
    console.log('AFTER ', JSON.stringify(await read()))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
