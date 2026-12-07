// N5 裱花袋净空保险 · 行为测试
// 验证：1) 轮廓常量与 scene-kitchen.js 的实际 profile 一致；
//      2) 正常挤花姿态下保险不触发（不改变既有观感）；
//      3) 人为把袋位压低到会穿模时，保险把袋身抬回表面之上。
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { BAG_PROFILE, NOZZLE_PROFILE, bagMinAlong, liftBagAboveSurface } = require('../miniprogram/pages/kitchen/core/bag-clearance.js')
const { setBagPressure } = require('../miniprogram/pages/kitchen/core/bag-pressure.js')

const SK = path.join(__dirname, '../miniprogram/pages/kitchen/core/scene-kitchen.js')
const source = fs.readFileSync(SK, 'utf8')

// 与 buildPipingBag 相同的参数重建一个真实袋身，用顶点实测校验解析轮廓
function buildBag() {
  const group = new THREE.Group()
  const clothGeo = new THREE.LatheGeometry(BAG_PROFILE.map(([s, r]) => new THREE.Vector2(r, s)), 32)
  const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial())
  cloth.name = 'bag-cloth'
  cloth.rotation.z = -Math.PI / 2
  group.add(cloth)
  // 花嘴：Lathe 的 y 经 rotation.z=+π/2 转到 -X，再加 pivot.x=0.004，
  // 所以袋局部 x = 0.004 - y，即 y = 0.004 - s
  const nozzleGeo = new THREE.LatheGeometry(NOZZLE_PROFILE.map(([s, r]) => new THREE.Vector2(r, .004 - s)), 16)
  const nozzle = new THREE.Mesh(nozzleGeo, new THREE.MeshStandardMaterial())
  nozzle.rotation.z = Math.PI / 2
  const pivot = new THREE.Group()
  pivot.position.set(0.004, 0, 0)
  pivot.add(nozzle)
  group.add(pivot)
  return group
}

// 顶点实测：指定网格沿 normal 的最小投影（相对 bag 原点）
function measuredMinAlong(bag, normal, filter) {
  bag.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  let lowest = Infinity
  bag.traverse(o => {
    if (!o.isMesh) return
    if (filter && !filter(o)) return
    const pos = o.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
      const proj = v.dot(normal)
      if (proj < lowest) lowest = proj
    }
  })
  return lowest
}
const clothOnly = o => o.name === 'bag-cloth'

test('袋身轮廓常量与 scene-kitchen.js 的 buildPipingBag profile 一致', () => {
  // scene-kitchen.js 里 profile 是 (半径, 轴向高度) 的 Vector2 列表
  const block = source.slice(source.indexOf('const profile = ['), source.indexOf('const clothGeo'))
  const pairs = [...block.matchAll(/Vector2\(([\d.]+),\s*([\d.]+)\)/g)].map(m => [+m[2], +m[1]])
  assert.equal(pairs.length, BAG_PROFILE.length, '轮廓点数应一致')
  pairs.forEach(([s, r], i) => {
    assert.ok(Math.abs(s - BAG_PROFILE[i][0]) < 1e-9, `第 ${i} 点轴向距离应一致`)
    assert.ok(Math.abs(r - BAG_PROFILE[i][1]) < 1e-9, `第 ${i} 点半径应一致`)
  })
})

test('解析净空与真实顶点实测一致（竖直姿态）', () => {
  const bag = buildBag()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0))
  const normal = new THREE.Vector3(0, 1, 0)
  const analytic = bagMinAlong(bag, normal)
  const measured = measuredMinAlong(bag, normal, clothOnly)
  assert.ok(Math.abs(analytic - measured) < 1e-4, `解析 ${analytic} 与实测 ${measured} 偏差应 < 0.1mm`)
})

test('解析净空与真实顶点实测一致（挤花倾斜姿态）', () => {
  const bag = buildBag()
  const dir = new THREE.Vector3(.18, -1, -.26).normalize()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir)
  const normal = new THREE.Vector3(0, 1, 0)
  const analytic = bagMinAlong(bag, normal)
  const measured = measuredMinAlong(bag, normal, clothOnly)
  assert.ok(Math.abs(analytic - measured) < 1e-4, `解析 ${analytic} 与实测 ${measured} 偏差应 < 0.1mm`)
})

test('解析净空与真实顶点实测一致（侧面水平姿态）', () => {
  const bag = buildBag()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(-1, 0, 0))
  const normal = new THREE.Vector3(1, 0, 0)
  const analytic = bagMinAlong(bag, normal)
  const measured = measuredMinAlong(bag, normal, clothOnly)
  assert.ok(Math.abs(analytic - measured) < 1e-4, `解析 ${analytic} 与实测 ${measured} 偏差应 < 0.1mm`)
})

test('正常挤花姿态下保险不触发（不改变既有观感）', () => {
  const bag = buildBag()
  const dir = new THREE.Vector3(.18, -1, -.26).normalize()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir)
  const point = new THREE.Vector3(0, 1.1, 0)
  bag.position.copy(point).addScaledVector(dir, -.016)
  bag.position.y += .002
  const before = bag.position.clone()
  const lift = liftBagAboveSurface(bag, point, new THREE.Vector3(0, 1, 0))
  assert.equal(lift, 0, '正常姿态不应抬高')
  assert.deepEqual(bag.position.toArray(), before.toArray())
})

test('袋位压低到会穿模时，保险把袋身抬回表面之上', () => {
  const bag = buildBag()
  const dir = new THREE.Vector3(.18, -1, -.26).normalize()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir)
  const point = new THREE.Vector3(0, 1.1, 0)
  const normal = new THREE.Vector3(0, 1, 0)
  // 人为把袋子压到表面以下 2cm
  bag.position.copy(point).addScaledVector(dir, -.016)
  bag.position.y -= .02
  const lowestBefore = measuredMinAlong(bag, normal, clothOnly) - point.y
  assert.ok(lowestBefore < 0, '压低后袋身应低于表面（构造穿模）')
  const lift = liftBagAboveSurface(bag, point, normal)
  assert.ok(lift > 0, '应触发抬高')
  const lowestAfter = measuredMinAlong(bag, normal, clothOnly) - point.y
  assert.ok(lowestAfter >= .004 - 1e-6, `抬高后袋身应高于表面 ≥4mm，实测 ${(lowestAfter * 1000).toFixed(2)}mm`)
})

test('侧面姿态下压低同样被拦住', () => {
  const bag = buildBag()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(-1, 0, 0))
  const point = new THREE.Vector3(.157, 1.0, 0)
  const normal = new THREE.Vector3(1, 0, 0)
  bag.position.copy(point).addScaledVector(normal, .017)
  bag.position.addScaledVector(normal, -.03)   // 往蛋糕里推 3cm
  const lowestBefore = measuredMinAlong(bag, normal, clothOnly) - point.dot(normal)
  assert.ok(lowestBefore < 0, '应构造出穿模')
  const lift = liftBagAboveSurface(bag, point, normal)
  assert.ok(lift > 0)
  const lowestAfter = measuredMinAlong(bag, normal, clothOnly) - point.dot(normal)
  assert.ok(lowestAfter >= .004 - 1e-6, `抬高后净空应 ≥4mm，实测 ${(lowestAfter * 1000).toFixed(2)}mm`)
})

test('保险在挤压变形后仍然有效', () => {
  const bag = buildBag()
  const dir = new THREE.Vector3(.18, -1, -.26).normalize()
  bag.quaternion.setFromUnitVectors(new THREE.Vector3(-1, 0, 0), dir)
  setBagPressure(bag, 1)   // 满压：袋身中段收窄、轴向缩短
  const point = new THREE.Vector3(0, 1.1, 0)
  const normal = new THREE.Vector3(0, 1, 0)
  bag.position.copy(point).addScaledVector(dir, -.016)
  bag.position.y -= .03
  liftBagAboveSurface(bag, point, normal)
  const lowestAfter = measuredMinAlong(bag, normal, clothOnly) - point.y
  assert.ok(lowestAfter >= .004 - 1e-3, `挤压后净空应 ≥4mm，实测 ${(lowestAfter * 1000).toFixed(2)}mm`)
})

test('两个阶段都接入了保险', () => {
  const finishing = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/finishing.js'), 'utf8')
  const assembly = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/assembly.js'), 'utf8')
  assert.match(finishing, /liftBagAboveSurface\(this\.bag, point, TOP_NORMAL\)/, 'pipe 阶段应接入')
  assert.match(assembly, /liftBagAboveSurface\(this\.bag, stroke\.point, stroke\.normal\)/, 'coatPipe 阶段应接入')
})

test('保险不改动评分与金币逻辑、不写存档', () => {
  const src = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/core/bag-clearance.js'), 'utf8')
  assert.doesNotMatch(src, /setStorage|getStorage|globalSave|coins|score/i)
})
