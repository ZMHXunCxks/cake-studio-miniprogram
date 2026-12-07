const automator = require('./node_modules/miniprogram-automator')
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await new Promise(r => setTimeout(r, 3500))
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const Box3 = p.outer.top.smooth.geometry.boundingBox?.constructor
      const out = {}
      for (const key of ['flour', 'sugar', 'milk', 'oil', 'eggs']) {
        const item = p.ingredients.items[key]
        item.updateMatrixWorld(true)
        // 手工算世界包围盒（不依赖 Box3）
        const v = item.position.clone()
        let minX = Infinity, maxX = -Infinity
        item.traverse(o => {
          if (!o.isMesh) return
          const pos = o.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
            if (v.x < minX) minX = v.x
            if (v.x > maxX) maxX = v.x
          }
        })
        let labels = 0
        item.traverse(o => { if (o.isMesh && o.geometry.type === 'PlaneGeometry') labels++ })
        out[key] = { minX: +minX.toFixed(3), maxX: +maxX.toFixed(3), centerX: +((minX + maxX) / 2).toFixed(3), width: +(maxX - minX).toFixed(3), labels }
      }
      return out
    })
    console.log(JSON.stringify(info, null, 1))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
