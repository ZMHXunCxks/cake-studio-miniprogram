// N9 报告图：夹心层上连放三份草莓果酱（修复后）vs 旧模型（模拟修复前）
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
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')
    await wait(500)
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.checkpoint = {
        phase: 'fill1Fruit',
        order: p.data.order,
        recipe: p.data.recipe,
        eggsLeft: 0,
        sliceCount: 1,
        turnSpeed: 0,
        creamLayers: { fill1: 'white' },
        fruitLayers: [{}, {}],
        coatCoverage: 0
      }
      await p.restoreCheckpoint()
      // 恢复会把阶段落到 fill1Pipe，这里明确切回放水果的阶段
      p.setData({ phase: 'fill1Fruit', fruitType: 'jam', appliedCream: 'white' })
      const V = p.camera.position.constructor
      p.cameraPhase = p.data.phase
      p.cameraMove = null
      p.camera.position.set(0.02, 1.5, 0.42)
      p.camera.lookAt(new V(0, 1.06, 0))
      p.yaw = p.camera.rotation.y
      p.pitch = p.camera.rotation.x
      p.camera.updateMatrixWorld(true)
    })
    await wait(800)

    // 修复后：直接用页面自己的 createFruitModel 造果酱（用户存档未必拥有果酱，走点放会被拦）
    const placed = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const f = p.fillings[0]
      // 先把这一层奶油抹好，果酱应该落在奶油面上而不是裸胚上
      f.ridge.visible = false
      f.smooth.material.alphaMap = null
      f.smooth.material.transparent = false
      f.smooth.material.alphaTest = 0
      f.smooth.material.color.set(0xffffff)
      f.smooth.visible = true
      const group = f.fruits
      while (group.children.length) group.remove(group.children[0])
      for (const [x, z] of [[-0.02, 0.01], [0, 0], [0.02, -0.01]]) {
        const fruit = p.createFruitModel('jam')
        fruit.userData.type = 'jam'
        fruit.position.set(x, -0.0032, z)
        group.add(fruit)
      }
      return { count: group.children.length, types: group.children.map(c => c.userData.type), radius: group.children[0].userData.radius, minGap: group.children[0].userData.minGap }
    })
    console.log('PLACED', JSON.stringify(placed))
    await wait(500)
    await canvasShot(m, 'n9-jam-after')

    // 模拟修复前：旧模型（压扁圆球 + 果粒），间距按旧阈值 0.023 摆不开
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const f = p.fillings[0]
      while (f.fruits.children.length) f.fruits.remove(f.fruits.children[0])
      let Sphere = null
      p.scene.traverse(o => { if (o.isMesh && o.geometry.type === 'SphereGeometry' && !Sphere) Sphere = o.geometry.constructor })
      const Mesh = p.sponge.constructor
      const Mat = p.outer.top.smooth.material.constructor
      const Group = f.fruits.constructor
      for (const [x, z] of [[-0.03, 0.012], [0, 0], [0.03, -0.012]]) {
        const g = new Group()
        const body = new Mesh(new Sphere(.017, 28, 16), new Mat({ color: 0xa92f43, roughness: .38 }))
        body.scale.set(1, .25, .82)
        g.add(body)
        g.position.set(x, -0.0032, z)
        f.fruits.add(g)
      }
    })
    await wait(400)
    await canvasShot(m, 'n9-jam-before')
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
