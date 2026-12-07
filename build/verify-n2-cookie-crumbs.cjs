const assert = require('node:assert/strict')
const fs = require('node:fs')
const crypto = require('node:crypto')
const path = require('node:path')
const Module = require('node:module')
const { test } = require('node:test')
const THREE = require('../miniprogram/pages/kitchen/libs/three.js')
const { disposeScene } = require('../miniprogram/pages/kitchen/core/dispose-scene.js')
const { buildKitchen } = require('../miniprogram/pages/kitchen/core/scene-kitchen.js')
const assembly = require('../miniprogram/pages/kitchen/assembly.js')
const fruitPath = require.resolve('../miniprogram/pages/kitchen/core/fruit-models.js')
const { createFruitModel, loadFruitAtlas } = require(fruitPath)
const evidence = path.join(__dirname, 'n2-20261206')
const limit = .008000001

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 3e-9, `${actual} m is within 3 nm of Blender's ${expected} m`)
}

function meshesOf(object) {
  const meshes = []
  object.traverse(item => { if (item.isMesh) meshes.push(item) })
  return meshes
}

function trianglesOf(mesh) {
  const { position } = mesh.geometry.attributes
  const { index } = mesh.geometry
  return (index ? index.count : position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1)
}

function connectedCrumbs(mesh) {
  const { position, color, uv } = mesh.geometry.attributes
  const { index } = mesh.geometry
  const members = new Map()
  const components = new Set()
  for (let offset = 0; offset < (index ? index.count : position.count); offset += 3) {
    const vertices = Array.from({ length: 3 }, (_, corner) => {
      const i = index ? index.getX(offset + corner) : offset + corner
      const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      return {
        point, key: point.toArray().map(n => Math.round(n * 1e9)).join(','),
        color: [color.getX(i), color.getY(i), color.getZ(i)],
        uv: [uv.getX(i), uv.getY(i)]
      }
    })
    assert.equal(new Set(vertices.map(vertex => vertex.key)).size, 3, 'each triangle has distinct vertices')
    const [first, second, third] = vertices.map(vertex => vertex.point)
    assert.ok(second.clone().sub(first).cross(third.clone().sub(first)).lengthSq() > 0, 'triangle area is positive')
    const existing = new Set(vertices.map(vertex => members.get(vertex.key)).filter(Boolean))
    const component = existing.values().next().value || { vertices: new Map(), triangles: [] }
    components.add(component)
    for (const connected of existing) {
      if (connected === component) continue
      for (const [key, vertex] of connected.vertices) {
        component.vertices.set(key, vertex)
        members.set(key, component)
      }
      component.triangles.push(...connected.triangles)
      components.delete(connected)
    }
    for (const vertex of vertices) {
      component.vertices.set(vertex.key, vertex)
      members.set(vertex.key, component)
    }
    component.triangles.push(vertices)
  }
  return Array.from(components, component => {
    const points = [...component.vertices.values()].map(vertex => vertex.point)
    const edges = new Map()
    for (const triangle of component.triangles) {
      for (let i = 0; i < 3; i++) {
        const edge = [triangle[i].key, triangle[(i + 1) % 3].key].sort().join('|')
        edges.set(edge, (edges.get(edge) || 0) + 1)
      }
    }
    assert.ok([...edges.values()].every(count => count === 2), 'each crumb has a closed surface')
    let diameter = 0
    for (const a of points) for (const b of points) diameter = Math.max(diameter, a.distanceTo(b))
    return { ...component, diameter }
  })
}

function mockPage({ cookieFails = false, fruitFails = false, holdCookie = false } = {}) {
  const loaded = []
  const drawing = []
  const context = {
    clearRect(...args) { drawing.push(['clear', ...args]) },
    fillRect(...args) { drawing.push(['fill', this.fillStyle, ...args]) },
    drawImage(image, ...args) { drawing.push(['draw', image.src, ...args]) }
  }
  let requestCookie
  let finishCookie
  const cookieRequested = new Promise(resolve => { requestCookie = resolve })
  const canvas = {
    getContext(kind) { assert.equal(kind, '2d'); return context },
    createImage() {
      return {
        set src(url) {
          this.url = url
          loaded.push(url)
          const cookie = url.endsWith('/cookie-crumbs.webp')
          this.width = this.height = 256
          const finish = () => (cookie ? cookieFails : fruitFails) ? this.onerror() : this.onload()
          if (cookie && holdCookie) {
            finishCookie = finish
            requestCookie()
          } else {
            queueMicrotask(finish)
          }
        },
        get src() { return this.url }
      }
    }
  }
  return {
    canvas, loaded, drawing, cookieRequested, finishCookie() { finishCookie() },
    async getCanvas(selector) { assert.equal(selector, '#tex-fruit'); return canvas }
  }
}

function withRandom(value, action) {
  const original = Math.random
  Math.random = () => value
  try { return action() } finally { Math.random = original }
}

function modelFingerprint(object) {
  const hash = crypto.createHash('sha256')
  object.traverse(item => {
    hash.update(JSON.stringify([item.type, item.position.toArray(), item.rotation.toArray(), item.scale.toArray()]))
    if (!item.isMesh) return
    for (const attribute of Object.values(item.geometry.attributes)) hash.update(Buffer.from(attribute.array.buffer))
    if (item.geometry.index) hash.update(Buffer.from(item.geometry.index.array.buffer))
    if (item.instanceMatrix) hash.update(Buffer.from(item.instanceMatrix.array.buffer))
    const m = item.material
    hash.update(JSON.stringify([m.type, m.color.toArray(), m.roughness, m.vertexColors, !!m.map, m.bumpScale, m.opacity]))
  })
  return hash.digest('hex')
}

for (const filling of [false, true]) {
  test(`${filling ? '夹心' : '顶饰'}实建单批饼干碎，尺寸、断面、数量、面数符合预算`, t => {
    const model = createFruitModel('cookie', filling ? undefined : {}, filling)
    model.updateMatrixWorld(true)
    const shadow = model.userData.contactShadow
    const meshes = meshesOf(model).filter(mesh => mesh !== shadow)
    assert.equal(meshes.length, 1, 'one batched cookie mesh')
    const [mesh] = meshes
    assert.ok(mesh.material.isMeshStandardMaterial)
    assert.equal(mesh.material.vertexColors, true)
    assert.equal(mesh.material.map, null)
    assert.equal(mesh.material.transparent, false)
    assert.equal(model.userData.radius, filling ? .013 : .019)
    const crumbs = connectedCrumbs(mesh)
    assert.equal(crumbs.length, 10)
    assert.equal(model.userData.crumbCount, crumbs.length)
    assert.ok(crumbs.every(crumb => crumb.diameter <= limit && crumb.triangles.length <= 60))
    assert.ok(Math.max(...crumbs.map(crumb => crumb.diameter)) > Math.min(...crumbs.map(crumb => crumb.diameter)) * 1.2)
    const allFaces = meshesOf(model).reduce((n, item) => n + trianglesOf(item), 0)
    assert.ok(allFaces <= 400)
    assert.equal(trianglesOf(shadow), 20)
    const bounds = new THREE.Box3().setFromObject(mesh, true)
    const size = bounds.getSize(new THREE.Vector3())
    assert.ok(Math.abs(bounds.min.y) < 1e-8)
    assert.ok(size.x > (filling ? .015 : .022) && size.z > (filling ? .015 : .022), 'crumbs are scattered')
    for (const crumb of crumbs) {
      const colors = crumb.triangles.flat().map(vertex => vertex.color[0])
      assert.ok(Math.max(...colors) > .7 && Math.min(...colors) < .18, 'cocoa and cream in each piece')
    }
    const parameters = require('../docs/ref/cookie-crumb-params.json')
    assert.deepEqual(require('../miniprogram/pages/kitchen/core/cookie-crumbs-data.js'), parameters)
    const blender = require('./n2-20261206/blender-metrics.json')
    assert.equal(parameters.scatter.seed, 7)
    assert.ok(blender.minimumProjectionGapMetres > 0)
    assert.equal(allFaces, blender.batchTriangles)
    assert.deepEqual(crumbs.map(crumb => crumb.triangles.length), blender.pieceTriangles)
    const scale = filling ? .73 : 1
    const maxDiameterM = Math.max(...crumbs.map(crumb => crumb.diameter))
    crumbs.forEach((crumb, i) => close(crumb.diameter, blender.diametersMetres[i] * scale))
    const dimensionsM = size.toArray()
    dimensionsM.forEach((extent, i) => close(extent, blender.boundsMetres[i] * scale))
    t.diagnostic(JSON.stringify({ count: crumbs.length, maxDiameterM, faces: allFaces, dimensionsM }))
  })
}

test('饼干碎固定局部散布和整体朝向，其他水果保留原模型与随机朝向', () => {
  const a = withRandom(.1, () => createFruitModel('cookie'))
  const b = withRandom(.8, () => createFruitModel('cookie'))
  assert.equal(modelFingerprint(a), modelFingerprint(b))
  const baseline = new Module(fruitPath, module)
  baseline.filename = fruitPath
  baseline.paths = module.paths
  baseline._compile(fs.readFileSync(path.join(evidence, 'baseline/fruit-models.js'), 'utf8'), fruitPath)
  const atlas = new THREE.CanvasTexture({})
  // jam 已由 N9（草莓果酱重建成一摊）合法重建，不再与 N2 基线比对；
  // 果酱的形态、尺寸、面数与可复现性由 build/verify-n9-jam-puddle.cjs 覆盖。2026-12-07 同步。
  for (const type of ['strawberry', 'mango', 'blueberry', 'chocolate', 'kiwi', 'banana', 'peach', 'pineapple', 'pudding']) {
    for (const filling of [false, true]) {
      const previous = withRandom(.12, () => baseline.exports.createFruitModel(type, atlas, filling))
      const current = withRandom(.12, () => createFruitModel(type, atlas, filling))
      assert.equal(modelFingerprint(current), modelFingerprint(previous), type)
    }
    const another = withRandom(.7, () => createFruitModel(type, atlas))
    assert.equal(another.rotation.y, (.7 - .5) * 1.3, type)
  }
})

test('共享水果图集，草莓 UV 保留在左上，饼干碎 UV 位于右下，释放一次', async () => {
  const page = mockPage()
  await loadFruitAtlas(page)
  assert.deepEqual(page.loaded, ['/pages/kitchen/images/fruit-toppings.webp', '/pages/kitchen/images/cookie-crumbs.webp'])
  const atlas = page.fruitAtlas
  assert.ok(atlas.isCanvasTexture && atlas.userData.cookieReady)
  assert.equal(atlas.image, page.canvas)
  assert.deepEqual([page.canvas.width, page.canvas.height], [256, 256])
  assert.equal(atlas.colorSpace, THREE.SRGBColorSpace)
  assert.deepEqual(page.drawing, [
    ['draw', page.loaded[0], 0, 0], ['clear', 128, 128, 128, 128],
    ['fill', '#674236', 128, 128, 128, 128], ['draw', page.loaded[1], 128, 128, 128, 128],
    ['fill', '#ffffff', 128, 128, 4, 4]
  ])
  const berry = createFruitModel('strawberry', atlas)
  const cookie = createFruitModel('cookie', atlas)
  const [berryMesh] = meshesOf(berry).filter(mesh => mesh.material.map === atlas)
  const [cookieMesh] = meshesOf(cookie).filter(mesh => mesh.material.map === atlas)
  assert.ok(berryMesh && cookieMesh)
  for (const [mesh, predicate] of [
    [berryMesh, (u, v) => u < .5 && v > .5],
    [cookieMesh, (u, v) => u > .5 && u < 1 && v > 0 && v < .5]
  ]) {
    const { uv } = mesh.geometry.attributes
    for (let i = 0; i < uv.count; i++) assert.ok(predicate(uv.getX(i), uv.getY(i)))
  }
  const { uv } = cookieMesh.geometry.attributes
  const firstWhiteTexel = [.5078125, .4921875]
  let swatchSamples = 0
  const tiles = new Set()
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = [uv.getX(i), uv.getY(i)]
    if (u === firstWhiteTexel[0] && v === firstWhiteTexel[1]) swatchSamples++
    else tiles.add(`${Math.floor((u - .5) * 4)}:${Math.floor((.5 - v) * 4)}`)
  }
  assert.ok(swatchSamples > 0, 'side faces sample white for the vertex colors')
  assert.equal(tiles.size, 4, 'cap faces draw from all four generated pictures')
  let disposed = 0
  atlas.addEventListener('dispose', () => { disposed++ })
  const scene = new THREE.Group().add(berry, cookie, createFruitModel('cookie', atlas, true))
  disposeScene(cookie)
  assert.equal(disposed, 0)
  assert.ok(disposeScene(scene, true).has(atlas))
  assert.equal(disposed, 1)
})

test('饼干碎图集加载失败仍使用彩色几何，并保留草莓贴图', async () => {
  const page = mockPage({ cookieFails: true })
  const noAtlas = mockPage({ fruitFails: true })
  const warns = []
  const warn = console.warn
  console.warn = (...args) => { warns.push(args.join(' ')) }
  try {
    await loadFruitAtlas(page)
    await loadFruitAtlas(noAtlas)
  } finally {
    console.warn = warn
  }
  assert.equal(page.loaded.length, 2)
  assert.match(warns.join('\n'), /cookie-crumbs\.webp/)
  assert.ok(page.fruitAtlas.isCanvasTexture && !page.fruitAtlas.userData.cookieReady)
  assert.equal(page.drawing.length, 1)
  assert.ok(meshesOf(createFruitModel('strawberry', page.fruitAtlas)).some(mesh => mesh.material.map === page.fruitAtlas))
  const cookie = createFruitModel('cookie', page.fruitAtlas)
  const [mesh] = meshesOf(cookie)
  assert.equal(mesh.material.map, null)
  assert.ok(mesh.material.vertexColors)
  assert.equal(cookie.userData.crumbCount, 10)
  assert.equal(noAtlas.loaded.length, 1)
  assert.equal(noAtlas.fruitAtlas, undefined)
  assert.equal(noAtlas.drawing.length, 0)
})

test('页面退出后晚到的饼干碎纹理不绘制也不生成纹理对象', async () => {
  const page = mockPage({ holdCookie: true })
  const loading = loadFruitAtlas(page)
  const requested = await Promise.race([page.cookieRequested.then(() => true), loading.then(() => false)])
  assert.equal(requested, true)
  page._disposed = true
  page.finishCookie()
  await loading
  assert.equal(page.fruitAtlas, undefined)
  assert.equal(page.drawing.length, 1)
})

test('厨房放置命中隐藏条纹时，10 块饼干碎仍露在可见奶油表面', t => {
  const context = buildKitchen(THREE)
  const page = Object.assign(Object.create(assembly), context, {
    data: { fillingOptions: ['cookie', 'strawberry'].map(key => ({ key, owned: true })) },
    setData(patch) { Object.assign(this.data, patch) }
  })
  const down = new THREE.Vector3(0, -1, 0)
  const hitOn = (surface, x) => {
    const above = surface.localToWorld(new THREE.Vector3(x, 0, .05))
    const [hit] = new THREE.Raycaster(above, down).intersectObject(surface, false)
    assert.ok(hit, 'the touch yields a real mesh intersection')
    return hit
  }
  for (const cakeScale of [1, .76]) {
    context.cake.scale.y = cakeScale
    for (const [index, phase] of ['fill1Fruit', 'fill2Fruit'].entries()) {
      page.setData({ phase, fruitType: 'cookie' })
      page.fruitLayers = [{}, {}]
      page.fruitCount = 0
      const target = page.currentTargets()[0]
      const { ridge, smooth } = target
      const { fruits } = page.fillings[index]
      fruits.clear()
      ridge.visible = false
      smooth.visible = true
      context.scene.updateMatrixWorld(true)
      for (const [surface, x] of [[smooth, -.035], [ridge, 0]]) {
        // Hidden-ridge hits reproduce the lower intersection seen on the simulator.
        const hit = hitOn(surface, x)
        page.placeFruit(hit, target)
        page.advanceIngredients(Date.now() + 500)
        const group = fruits.children.at(-1)
        const mesh = group.getObjectByName('cookie-crumbs')
        group.updateWorldMatrix(true, true)
        const crumbs = connectedCrumbs(mesh)
        const appears = crumb => crumb.triangles.some(vertices => {
          const sample = vertices.reduce((point, vertex) => point.add(vertex.point), new THREE.Vector3()).divideScalar(3)
          sample.y += .05
          return new THREE.Raycaster(sample, down).intersectObjects([smooth, mesh], false)[0]?.object === mesh
        })
        const visible = crumbs.filter(appears).length
        t.diagnostic(JSON.stringify({ phase, cakeScale, hit: surface === smooth ? 'visible-smooth' : 'hidden-ridge', restY: group.position.y, visible, count: crumbs.length }))
        assert.equal(visible, 10, 'every crumb has a visible surface from above')
        close(group.position.y, -.0032)
        close(group.position.x, x)
      }
      page.setData({ fruitType: 'strawberry' })
      page.placeFruit(hitOn(ridge, .035), target)
      page.advanceIngredients(Date.now() + 500)
      const strawberry = fruits.children.at(-1)
      assert.equal(strawberry.userData.type, 'strawberry')
      close(strawberry.position.y, -.0052)
      close(strawberry.position.x, .035)
      assert.equal(page.data.fruitCount, 3)
      assert.deepEqual(page.fruitLayers[index], { cookie: 2, strawberry: 1 })
    }
  }
})
