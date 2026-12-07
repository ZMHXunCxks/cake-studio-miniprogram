// N9 专项：草莓果酱重建成「一摊」并可重复放。
// 旧实现是压扁球体 + 13 个小球（扁圆糖果）。目标：不规则摊状、中心厚边缘薄、
// 可叠成一片；接口签名 createFruitModel('jam', atlas, filling) 不变；不引入贴图。
// 运行：node --test --test-reporter=tap build/verify-n9-jam-puddle.cjs
const assert = require('node:assert/strict')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { createFruitModel } = require('../miniprogram/pages/kitchen/core/fruit-models.js')
const { createJamPuddle, JAM_RADIUS, JAM_SEED } = require('../miniprogram/pages/kitchen/core/jam-puddle.js')

const trianglesOf = root => {
  let count = 0
  root.traverse(o => {
    if (!o.isMesh) return
    const geo = o.geometry
    count += (geo.index ? geo.index.count : geo.attributes.position.count) / 3
  })
  return count
}

const boundsOf = root => {
  root.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(root)
}

test('果酱摊半径在 2.5~3cm 之间', () => {
  const model = createJamPuddle()
  const box = boundsOf(model)
  const halfWidth = (box.max.x - box.min.x) / 2
  assert.ok(halfWidth >= .025 && halfWidth <= .03, `半径 ${halfWidth} 应在 2.5~3cm`)
})

test('摊的轮廓不规则（不是规则圆）', () => {
  const model = createJamPuddle()
  const puddle = model.getObjectByName('jam-puddle')
  const pos = puddle.geometry.attributes.position
  const radii = []
  for (let i = 1; i < pos.count; i++) {
    const t = Math.floor((i - 1) / 18) + 1
    if (t !== 5) continue
    radii.push(Math.hypot(pos.getX(i), pos.getZ(i)))
  }
  const min = Math.min(...radii), max = Math.max(...radii)
  assert.ok(max - min > .002, `外圈半径应有不规则起伏，实际差 ${max - min}`)
})

test('中心厚、边缘薄、边缘微上翘', () => {
  const model = createJamPuddle()
  const puddle = model.getObjectByName('jam-puddle')
  const pos = puddle.geometry.attributes.position
  const centerY = pos.getY(0)
  const ringY = ring => pos.getY(1 + (ring - 1) * 18)
  assert.ok(centerY > ringY(3), '中心应比中圈厚')
  assert.ok(ringY(3) > ringY(4), '中圈应比外圈厚')
  assert.ok(ringY(5) > ringY(4), '最外圈应微上翘（挂壁）')
})

test('带果粒与籽', () => {
  const model = createJamPuddle()
  const extras = model.children.filter(c => c.name !== 'jam-puddle')
  assert.ok(extras.length >= 4, '应有果粒与籽')
  const seedColors = extras.map(c => c.material.color.getHex())
  assert.ok(seedColors.includes(0xF2D6A0), '应有籽色 #F2D6A0')
  assert.ok(seedColors.includes(0xE7796D), '应有果粒色 #E7796D')
})

test('整摊三角面不超过 300', () => {
  const model = createJamPuddle()
  const count = trianglesOf(model)
  assert.ok(count <= 300, `三角面 ${count} 应 ≤ 300`)
})

test('固定种子可复现', () => {
  const a = createJamPuddle(), b = createJamPuddle()
  const pa = a.getObjectByName('jam-puddle').geometry.attributes.position
  const pb = b.getObjectByName('jam-puddle').geometry.attributes.position
  assert.equal(pa.count, pb.count)
  for (let i = 0; i < pa.count; i++) {
    assert.ok(Math.abs(pa.getX(i) - pb.getX(i)) < 1e-12)
    assert.ok(Math.abs(pa.getY(i) - pb.getY(i)) < 1e-12)
    assert.ok(Math.abs(pa.getZ(i) - pb.getZ(i)) < 1e-12)
  }
  assert.equal(JAM_SEED, 11)
})

test('接口签名不变且返回带必要 userData', () => {
  const top = createFruitModel('jam', null, false)
  assert.ok(top.userData.contactShadow, '应带接触阴影')
  assert.equal(top.userData.type, 'jam')
  assert.ok(top.userData.radius > .019, '顶饰模式半径应大于旧值 .019')
  const filling = createFruitModel('jam', null, true)
  assert.ok(filling.userData.radius > .013, '夹心模式半径应大于旧值 .013')
})

test('可重复放：间距阈值放宽', () => {
  const top = createFruitModel('jam', null, false)
  assert.equal(top.userData.minGap, .008, '果酱间距阈值应为 .008')
  const other = createFruitModel('strawberry', null, false)
  assert.equal(other.userData.minGap, .023, '其他材料间距阈值保持 .023')
})

test('其他水果模型不受影响', () => {
  for (const type of ['strawberry', 'mango', 'blueberry', 'chocolate', 'kiwi', 'banana', 'peach', 'pineapple', 'pudding', 'cookie']) {
    const model = createFruitModel(type, null, false)
    assert.equal(model.userData.type, type)
    assert.ok(model.userData.contactShadow)
  }
})

test('厨房放置逻辑按类型取间距阈值', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const source = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/assembly.js'), 'utf8')
  assert.match(source, /this\.data\.fruitType === 'jam' \? \.008 : \.023/, 'placeFruit 应按类型取间距')
})

test('试摆放置半径按类型调整', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const source = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/preview.js'), 'utf8')
  assert.match(source, /item\.key === 'jam' \? \.026 : \.016/, '试摆半径应按类型调整')
  assert.match(source, /item\.cat === 'deco' \? \.028/, '装饰半径保持 .028')
})

test('不引入新贴图', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const source = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/core/jam-puddle.js'), 'utf8')
  assert.doesNotMatch(source, /loadCanvasImage|\.webp|\.png|texture|Texture/i, '果酱应纯程序化，不引入贴图')
})

test('摊面整体抬高，不会被奶油面埋住', () => {
  const model = createJamPuddle()
  const puddle = model.getObjectByName('jam-puddle')
  const pos = puddle.geometry.attributes.position
  const centerY = pos.getY(0)
  const rimY = pos.getY(1 + 4 * 18)
  // 点放会把模型原点压到奶油面下 1.2mm，摊面至少要高出 1.2mm 才露得出来
  assert.ok(centerY >= .0035, `中心高度 ${centerY} 应 ≥ 3.5mm`)
  assert.ok(rimY >= .002, `边缘高度 ${rimY} 应 ≥ 2mm`)
})

test('有裙边收到底面，边缘不悬空', () => {
  const model = createJamPuddle()
  const puddle = model.getObjectByName('jam-puddle')
  const pos = puddle.geometry.attributes.position
  let bottom = 0
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i)) < 1e-9) bottom++
  assert.equal(bottom, 18, '裙边应有 18 个落在 y=0 的顶点')
  const box = boundsOf(model)
  assert.ok(Math.abs(box.min.y) < 1e-6, '模型最低点应正好落在原点平面')
})
