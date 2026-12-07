// 探针：量出夹心奶油面与水果组的实际高度差，确定果酱摊面需要抬多少
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(150) }
  throw Error('Timeout: ' + label)
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await wait(500)
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')
    await wait(500)
    const info = await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.checkpoint = {
        phase: 'fill1Fruit', order: p.data.order, recipe: p.data.recipe, eggsLeft: 0,
        sliceCount: 1, turnSpeed: 0, creamLayers: { fill1: 'white' }, fruitLayers: [{}, {}], coatCoverage: 0
      }
      await p.restoreCheckpoint()
      p.setData({ phase: 'fill1Fruit', fruitType: 'jam', appliedCream: 'white' })
      const f = p.fillings[0]
      f.ridge.visible = false
      f.smooth.material.alphaMap = null
      f.smooth.material.transparent = false
      f.smooth.material.alphaTest = 0
      f.smooth.material.color.set(0xffffff)
      f.smooth.visible = true
      p.scene.updateMatrixWorld(true)
      const V = p.camera.position.constructor
      const rangeY = (root) => {
        const v = new V()
        let min = Infinity, max = -Infinity
        root.traverse(o => {
          if (!o.isMesh) return
          const pos = o.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
            if (v.y < min) min = v.y
            if (v.y > max) max = v.y
          }
        })
        return { min: +min.toFixed(4), max: +max.toFixed(4) }
      }
      const groupWorldY = f.fruits.getWorldPosition(new V()).y
      const smooth = rangeY(f.smooth)
      const ridge = rangeY(f.ridge)
      // 放一份果酱，量它的实际高度范围
      const fruit = p.createFruitModel('jam')
      fruit.position.set(0, -0.0032, 0)
      f.fruits.add(fruit)
      p.scene.updateMatrixWorld(true)
      const jam = rangeY(fruit)
      const puddle = fruit.getObjectByName('jam-puddle')
      const ppos = puddle.geometry.attributes.position
      let localMin = Infinity, localMax = -Infinity
      for (let i = 0; i < ppos.count; i++) { const y = ppos.getY(i); if (y < localMin) localMin = y; if (y > localMax) localMax = y }
      return {
        jamLocalY: { min: +localMin.toFixed(4), max: +localMax.toFixed(4), vertices: ppos.count },
        groupScale: fruit.scale.toArray().map(v => +v.toFixed(3)),
        groupPos: fruit.position.toArray().map(v => +v.toFixed(4)),
        fruitsGroupWorldY: +groupWorldY.toFixed(4),
        smoothWorldY: smooth,
        ridgeWorldY: ridge,
        jamWorldY: jam,
        creamMinusGroup: +(smooth.max - groupWorldY).toFixed(4),
        jamTopAboveCream: +(jam.max - smooth.max).toFixed(4),
        jamBottomVsCream: +(jam.min - smooth.max).toFixed(4)
      }
    })
    console.log(JSON.stringify(info, null, 1))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
