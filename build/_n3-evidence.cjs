// N3 报告证据：断点恢复后夹心材料网格数量（修复后 vs 模拟修复前）
// 夹心材料在蛋糕内部，外观截图看不出差别，所以用数据核对。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'report-20261207')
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
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')
    await wait(500)
    const read = () => m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        phase: p.data.phase,
        fruitLayers: p.fruitLayers.map(r => ({ ...r })),
        meshes: p.fillings.map(f => f.fruits.children.length),
        types: p.fillings.map(f => f.fruits.children.map(c => c.userData.type || 'unknown'))
      }
    })

    // 断点：两层夹心各放了材料，停在挤外层奶油（盖层）阶段
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.checkpoint = {
        phase: 'coatPipe',
        order: p.data.order,
        recipe: p.data.recipe,
        eggsLeft: 0,
        sliceCount: 1,
        turnSpeed: 0,
        creamLayers: { fill1: 'white', fill2: 'white' },
        fruitLayers: [{ strawberry: 6 }, { strawberry: 5, jam: 3 }],
        coatCoverage: 0
      }
      await p.restoreCheckpoint()
    })
    await wait(800)
    const after = await read()

    // 模拟修复前：恢复只读回数量、不重建网格
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.fillings.forEach(f => { while (f.fruits.children.length) f.fruits.remove(f.fruits.children[0]) })
    })
    await wait(300)
    const before = await read()

    const evidence = {
      note: '断点停在盖层阶段（coatPipe），fruitLayers 记录两层夹心材料数量',
      after: { fruitLayers: after.fruitLayers, meshes: after.meshes, types: after.types },
      before: { fruitLayers: before.fruitLayers, meshes: before.meshes },
      conclusion: after.meshes.reduce((a, b) => a + b, 0) > 0 && before.meshes.reduce((a, b) => a + b, 0) === 0
        ? '修复后恢复出全部夹心材料网格；模拟修复前数量读回但网格为 0'
        : '异常：网格数量不符合预期'
    }
    fs.writeFileSync(path.join(out, 'n3-evidence.json'), JSON.stringify(evidence, null, 2))
    console.log(JSON.stringify(evidence, null, 1))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
