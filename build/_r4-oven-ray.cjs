// 第四轮排查（只读）：烤箱内部有没有真实容积？从正面往里打射线，看先撞到谁、距离多少
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await wait(600)
    const res = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const group = p.oven.group
      group.updateWorldMatrix(true, true)
      const meshes = []
      group.traverse(o => { if (o.isMesh) meshes.push(o) })
      const inv = group.matrixWorld.clone().invert()
      const origin = new V(0, 0.125, 0.6).applyMatrix4(group.matrixWorld)   // 正面外 0.6m
      const dir = new V(0, 0, -1).transformDirection(group.matrixWorld)     // 朝 -z（往烤箱里）
      p.raycaster.set(origin, dir)
      const hits = p.raycaster.intersectObjects(meshes, false)
      const list = hits.slice(0, 12).map(h => ({
        name: h.object.name,
        dist: +h.distance.toFixed(4),
        localZ: +new V().copy(h.point).applyMatrix4(inv).z.toFixed(4),
        localY: +new V().copy(h.point).applyMatrix4(inv).y.toFixed(4),
        side: h.object.material && h.object.material.side,
        transparent: !!(h.object.material && h.object.material.transparent)
      }))
      // 玻璃门单独再打一次（玻璃是半透明，可能被前面挡住）
      return { hitCount: hits.length, list, meshNames: meshes.map(o => o.name) }
    })
    console.log('射线命中数', res.hitCount)
    console.log(JSON.stringify(res.list, null, 1))
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'oven-ray.json'), JSON.stringify(res, null, 1))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
