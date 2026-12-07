// 探针：模具 pan 的几何范围与父子关系，判断能否连模倒扣
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await wait(3500)
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.scene.updateMatrixWorld(true)
      const V = p.cake.position.constructor
      const bounds = (root) => {
        const v = new V()
        let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
        root.traverse(o => {
          if (!o.isMesh) return
          const pos = o.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
            const a = [v.x, v.y, v.z]
            for (let k = 0; k < 3; k++) { if (a[k] < min[k]) min[k] = a[k]; if (a[k] > max[k]) max[k] = a[k] }
          }
        })
        return { min: min.map(x => +x.toFixed(3)), max: max.map(x => +x.toFixed(3)) }
      }
      return {
        panParentIsCake: p.pan.parent === p.cake,
        panParentType: p.pan.parent && p.pan.parent.type,
        panLocalPos: p.pan.position.toArray().map(v => +v.toFixed(3)),
        panVisible: p.pan.visible,
        panWorld: bounds(p.pan),
        spongeWorld: bounds(p.sponge),
        cakeWorld: bounds(p.cake),
        counterTop: 0.955
      }
    })
    console.log(JSON.stringify(info, null, 1))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
