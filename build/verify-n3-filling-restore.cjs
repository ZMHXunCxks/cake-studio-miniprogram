// N3 专项：断点恢复必须重建已完成夹心层的材料网格。
// 背景：restoreCheckpoint 原先只把 cp.fruitLayers 的数量写回 this.fruitLayers，
// 没有在 fillings[i].fruits 里重建模型，恢复后夹心物在画面上消失。
// 运行：node --test --test-reporter=tap build/verify-n3-filling-restore.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { cakeGeometry, cakeSliceGeometry } = require('../miniprogram/pages/kitchen/core/cake-geometry.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')

let pageConfig
global.Page = config => { pageConfig = config }
require('../miniprogram/pages/kitchen/kitchen.js')

const MAX_RADIUS = 0.14        // placeFruit 允许的最大水平半径
const MIN_GAP = 0.023          // placeFruit 的防重叠间距
const REST_Y = -0.0032         // 命中光滑奶油时的落点高度（与 placeFruit 一致）

async function makePage(checkpoint) {
  const models = buildKitchen(THREE)
  models.sponge.geometry.dispose()
  models.sponge.geometry = cakeGeometry(THREE, .14, true)
  models.remainder.geometry.dispose()
  models.remainder.geometry = cakeSliceGeometry(THREE, models.SLICE_H * 2)
  models.slices.forEach((slice, index) => {
    slice.geometry.dispose()
    slice.geometry = cakeSliceGeometry(THREE, models.SLICE_H, index === 2)
  })
  const page = Object.assign(Object.create(pageConfig), models, {
    data: { ...pageConfig.data, phase: 'pipe', order: checkpoint.order },
    workRevision: 1,
    assemblyInit: Promise.resolve(),
    fruitAtlas: null,
    checkpoint,
    serratedHome: models.serrated.position.clone(),
    serratedHomeRot: models.serrated.rotation.clone(),
    spatulaHome: models.spatula.position.clone(),
    spatulaHomeRot: models.spatula.rotation.clone(),
    bagHome: models.bag.position.clone(),
    bagHomeRot: models.bag.rotation.clone(),
    cameraHome: models.camera.position.clone(),
    ingredientHomes: Object.fromEntries(Object.entries(models.ingredients.items)
      .map(([key, object]) => [key, object.position.clone()])),
    setData(patch, callback) { Object.assign(this.data, patch); if (callback) callback() },
    advancePhase(patch) { this.setData(patch) },
    beginPipeStage() {},
    saveCheckpoint() {}
  })
  await page.restoreCheckpoint()
  return page
}

const baseOrder = {
  cream: 'white',
  fillings: [{ key: 'cookie', name: '可可饼干碎', count: 2 }],
  rosettes: 6,
  decorations: [],
  wish: ''
}

const pipeCheckpoint = (fruitLayers) => ({
  phase: 'pipe',
  order: baseOrder,
  recipe: [],
  eggsLeft: 4,
  sliceCount: 1,
  turnSpeed: 20,
  creamLayers: { fill1: 'white', fill2: 'white', coat: 'white' },
  fruitLayers,
  coatCoverage: 85
})

const childrenOf = (page, index) => page.fillings[index].fruits.children

test('恢复后夹心材料网格数量等于存档记录', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 3, strawberry: 2 }, { jam: 4 }]))
  assert.equal(childrenOf(page, 0).length, 5, '第一层应重建 3 块饼干碎 + 2 颗草莓')
  assert.equal(childrenOf(page, 1).length, 4, '第二层应重建 4 份果酱')
})

test('重建的每个模型都带正确的材料类型标记', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 2, strawberry: 1 }, {}]))
  const types = childrenOf(page, 0).map(child => child.userData.type).sort()
  assert.deepEqual(types, ['cookie', 'cookie', 'strawberry'])
})

test('重建的模型数量记录同步写回 fruitLayers', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 3 }, { jam: 2 }]))
  assert.equal(page.fruitLayers[0].cookie, 3)
  assert.equal(page.fruitLayers[1].jam, 2)
})

test('重建位置都在允许半径内且互不重叠', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 12, strawberry: 12 }, { jam: 20 }]))
  for (const index of [0, 1]) {
    const items = childrenOf(page, index)
    assert.ok(items.length > 0, `第 ${index + 1} 层应有重建模型`)
    items.forEach((child, i) => {
      const radius = Math.hypot(child.position.x, child.position.z)
      assert.ok(radius <= MAX_RADIUS, `第 ${index + 1} 层第 ${i} 个半径 ${radius} 超过 ${MAX_RADIUS}`)
      items.slice(i + 1).forEach((other, j) => {
        const gap = Math.hypot(child.position.x - other.position.x, child.position.z - other.position.z)
        assert.ok(gap >= MIN_GAP, `第 ${index + 1} 层 ${i} 与 ${i + 1 + j} 间距 ${gap} 小于 ${MIN_GAP}`)
      })
    })
  }
})

test('重建落点高度与正常点放一致', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 2 }, {}]))
  childrenOf(page, 0).forEach(child => {
    assert.ok(Math.abs(child.position.y - REST_Y) < 1e-6, `落点高度 ${child.position.y} 应为 ${REST_Y}`)
  })
})

test('重建使用夹心模式尺寸而非顶饰尺寸', async () => {
  const page = await makePage(pipeCheckpoint([{ strawberry: 1 }, {}]))
  const [item] = childrenOf(page, 0)
  assert.equal(item.userData.radius, .013, '夹心模式 radius 应为 .013')
})

test('重建的模型带接触阴影且已可见', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 2 }, {}]))
  childrenOf(page, 0).forEach(child => {
    assert.ok(child.userData.contactShadow, '应带接触阴影')
    assert.equal(child.userData.contactShadow.visible, true, '恢复后阴影应直接可见')
  })
})

test('恢复不触发下落动画', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 3 }, { jam: 2 }]))
  assert.ok(!page.fruitDrops || page.fruitDrops.length === 0, '恢复不应留下落动画队列')
})

test('单种材料数量超过 40 时按 40 封顶', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 60 }, {}]))
  assert.equal(childrenOf(page, 0).length, 40)
  assert.equal(page.fruitLayers[0].cookie, 40)
})

test('存档没有 fruitLayers 时不重建任何模型', async () => {
  const page = await makePage(pipeCheckpoint(undefined))
  assert.equal(childrenOf(page, 0).length, 0)
  assert.equal(childrenOf(page, 1).length, 0)
})

test('存档记录为 0 或非法值时不重建', async () => {
  const page = await makePage(pipeCheckpoint([{ cookie: 0, strawberry: -3, jam: NaN }, {}]))
  assert.equal(childrenOf(page, 0).length, 0)
})

test('两次恢复结果一致（可复现）', async () => {
  const first = await makePage(pipeCheckpoint([{ cookie: 5 }, { jam: 3 }]))
  const second = await makePage(pipeCheckpoint([{ cookie: 5 }, { jam: 3 }]))
  const positions = page => childrenOf(page, 0).map(child => [child.position.x, child.position.y, child.position.z])
  assert.deepEqual(positions(first), positions(second))
})
