// N2 only. Real production placement/raycast and renderer; current storage restored in finally.
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const automator = require('./node_modules/miniprogram-automator')
const Jimp = require('./node_modules/jimp')
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs')
const out = path.join(__dirname, 'n2-20261206')
const before = process.argv.includes('--baseline'), prefix = before ? 'before' : 'after'
const write = (name, data) => fs.writeFileSync(path.join(out, name), JSON.stringify(data, null, 2))
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label) {
  const start = Date.now()
  while (Date.now() - start < 30000) {
    const result = await m.evaluate(fn)
    if (result) return result
    await wait(100)
  }
  throw Error('Timeout: ' + label)
}
async function shot(m, name) {
  const result = await m.evaluate(() => {
    const p = getCurrentPages().pop(), context = p.context || p
    context.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    const groups = p.trialGroup ? p.trialGroup.children : p.fillings[0].fruits.children
    return { png: p.canvas.toDataURL('image/png'), path: p.route, phase: p.data.phase,
      count: p.data.count ?? p.data.fruitCount, groupCount: groups.length,
      drawCalls: p.webglRenderer.info.render.calls, atlasReady: !!p.fruitAtlas,
      cookieReady: !!p.fruitAtlas?.userData.cookieReady,
      camera: { position: p.camera.position.toArray(), quaternion: p.camera.quaternion.toArray() },
      models: groups.map(group => {
        let triangles = 0, meshes = 0, mappedMeshes = 0
        group.traverse(o => {
          if (!o.isMesh) return
          meshes++
          triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1)
          const materials = Array.isArray(o.material) ? o.material : [o.material]
          if (materials.some(m => m.map)) mappedMeshes++
        })
        return { type: group.userData.type, data: group.userData, meshes, triangles, mappedMeshes }
      }) }
  })
  const file = `${prefix}-${name}.png`
  fs.writeFileSync(path.join(out, file), Buffer.from(result.png.split(',')[1], 'base64'))
  delete result.png
  result.file = 'build/n2-20261206/' + file
  if (!before && /close|top/.test(name)) {
    const control = await m.evaluate(() => {
      const p = getCurrentPages().pop(), groups = p.trialGroup ? p.trialGroup : p.fillings[0].fruits
      const visible = groups.visible
      groups.visible = false
      p.webglRenderer.render(p.scene, p.camera)
      const png = p.canvas.toDataURL('image/png')
      groups.visible = visible
      p.webglRenderer.render(p.scene, p.camera)
      return png
    })
    const controlFile = path.join(out, `${prefix}-${name}-no-cookie.png`)
    fs.writeFileSync(controlFile, Buffer.from(control.split(',')[1], 'base64'))
    const [a, b] = await Promise.all([Jimp.read(path.join(out, file)), Jimp.read(controlFile)])
    let changed = 0, clear = 0, peak = 0
    for (let i = 0; i < a.bitmap.data.length; i += 4) {
      let difference = 0
      for (let c = 0; c < 3; c++) difference = Math.max(difference, Math.abs(a.bitmap.data[i + c] - b.bitmap.data[i + c]))
      if (difference) changed++
      if (difference > 16) clear++
      peak = Math.max(peak, difference)
    }
    result.pixelVisibility = { changedPixels: changed, clearPixels: clear, maxChannelDifference: peak,
      controlFile: 'build/n2-20261206/' + path.basename(controlFile) }
  }
  return result
}
async function inspectionCamera(m, mode) {
  await m.evaluate(mode => {
    const p = getCurrentPages().pop(), ctx = p.context || p
    const group = p.trialGroup ? p.trialGroup.children[0] : p.fillings[0].fruits.children[0]
    const target = group.getWorldPosition(ctx.bag.position.clone())
    const delta = target.clone().set(mode === 'top' ? 0 : .025, mode === 'top' ? .18 : .115, mode === 'top' ? .025 : .135)
    p.camera.position.copy(target).add(delta)
    p.camera.lookAt(target)
    p.camera.updateMatrixWorld(true)
    p.cameraMove = null
    if (p.context) { p._n2CameraPinned = true; p.updateCamera = () => {} }
    else { p.cameraPhase = p.data.phase; p.yaw = p.camera.rotation.y; p.pitch = p.camera.rotation.x }
  }, mode)
}
function sourceHash() {
  const root = path.resolve(__dirname, '../miniprogram'), rows = []
  function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) walk(f); else rows.push([path.relative(root, f), crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]) } }
  walk(root)
  return crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex')
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { mode: prefix, method: 'Existing phase restored, cream setup in memory; cookie ownership option is a test fixture without purchase. Production touch/raycast places each batch and production drop animation settles. Close/top camera is an explicitly temporary inspection pose. No code/texture paint-over.', checks: [], shots: [], exceptions: [] }
  let backup
  const initialHash = sourceHash()
  const check = (name, pass, data) => { report.checks.push({ name, pass: !!pass, data }); if (!pass) throw Error(name) }
  try {
    m.on('exception', e => report.exceptions.push(e))
    report.device = await m.systemInfo()
    backup = await m.evaluate(() => ({ storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])), globalSave: JSON.parse(JSON.stringify(getApp().globalData.save)) }))
    write(prefix + '-storage-before.json', backup)
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets && p.fruitAtlas }, 'kitchen ready')
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true)
      const order = { ...p.data.order, fillings: [{ key: 'cookie', count: 1 }] }
      p.checkpoint = { phase: 'fill1Pipe', recipe: p.data.recipe, order, creamLayers: { fill1: 'white' }, fruitLayers: [{}, {}] }
      await p.restoreCheckpoint(); await p.initAssembly()
      p.finishPhaseTransition(true)
      p.fillMask('discSmooth'); p.clearMask('discRidge')
      const surface = p.fillings[0].smooth
      surface.visible = true; surface.material.alphaMap = null; surface.material.transparent = false; surface.material.alphaTest = 0; surface.material.needsUpdate = true
      p.fillings[0].ridge.visible = false
      p.resetRosetteMotion(true)
      p.fruitCount = 0; p.fruitLayers = [{}, {}]
      p.setData({ phase: 'fill1Fruit', stages: p.buildStagesFor('fill1Fruit'), fruitType: 'cookie', fruitCount: 0,
        layerBusy: false, reworking: false, viewMode: false, viewPanelOpen: false,
        fillingOptions: [{ key: 'cookie', name: '可可饼干碎', owned: true }] })
      p.finishPhaseTransition(true); p.frameWork(false)
    })
    await wait(500)
    report.shots.push(await shot(m, 'kitchen-empty'))
    for (const [index, x] of [[0, 0], [1, -.055], [2, .055]]) {
      const data = await m.evaluate(({ x, index }) => {
        const p = getCurrentPages().pop()
        const target = p.fillings[0].smooth.localToWorld(p.bag.position.clone().set(x, 0, 0)).project(p.camera)
        const at = { clientX: p.canvasRect.left + (target.x * .5 + .5) * p.width, clientY: p.canvasRect.top + (-target.y * .5 + .5) * p.height }
        p.onTouchStart({ touches: [at] }); p.onTouchEnd({ type: 'touchend', changedTouches: [at] })
        return { index, fruitCount: p.data.fruitCount, groupCount: p.fillings[0].fruits.children.length, record: p.fruitLayers[0].cookie, gesture: p.gesture?.kind }
      }, { x, index })
      check('厨房第' + (index + 1) + '次真实点放为一批，数量记一份', data.fruitCount === index + 1 && data.groupCount === index + 1 && data.record === index + 1, data)
      await wait(750)
      if (index === 0) {
        report.shots.push(await shot(m, 'kitchen-normal'))
        await inspectionCamera(m, 'near'); report.shots.push(await shot(m, 'kitchen-close'))
        await inspectionCamera(m, 'top'); report.shots.push(await shot(m, 'kitchen-top'))
        await m.evaluate(() => getCurrentPages().pop().frameWork(false))
      }
    }
    report.shots.push(await shot(m, 'kitchen-three-batches'))
    const storedBeforePreview = await m.evaluate(() => ({ storage: JSON.stringify(Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)]))), save: JSON.stringify(getApp().globalData.save) }))
    await m.reLaunch('/pages/kitchen/preview?key=cookie')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.trialGroup?.children.length === 1 && p.fruitAtlas }, 'cookie preview ready')
    // reLaunch saves the kitchen fixture checkpoint; preview itself must remain read-only.
    const previewBaseline = await m.evaluate(() => ({ storage: JSON.stringify(Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)]))), save: JSON.stringify(getApp().globalData.save) }))
    report.shots.push(await shot(m, 'preview-normal'))
    await inspectionCamera(m, 'near'); report.shots.push(await shot(m, 'preview-close'))
    await inspectionCamera(m, 'top'); report.shots.push(await shot(m, 'preview-top'))
    const previewState = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.onClear(); p.placeAt(0, 0); p.placeAt(-.05, 0); p.placeAt(.05, 0)
      return { count: p.data.count, groups: p.trialGroup.children.length,
        storage: JSON.stringify(Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)]))), save: JSON.stringify(getApp().globalData.save) }
    })
    check('试摆三次放置仍为三份且不写存档', previewState.count === 3 && previewState.groups === 3 && previewState.storage === previewBaseline.storage && previewState.save === previewBaseline.save, { count: previewState.count, groups: previewState.groups })
    const finalShots = report.shots.filter(s => s.groupCount > 0)
    if (!before) {
      check('厨房和试摆均加载生成图', finalShots.every(s => s.cookieReady && s.models.every(g => g.mappedMeshes >= 1)))
      check('单批含阴影面数不超过400', finalShots.every(s => s.models.every(g => g.triangles <= 400)), finalShots.map(s => ({ file: s.file, triangles: s.models.map(g => g.triangles) })))
      check('每批为10块碎屑', finalShots.every(s => s.models.every(g => g.data.crumbCount === 10)))
      const visibility = finalShots.filter(s => s.pixelVisibility && !/preview-top/.test(s.file))
      check('N2厨房近景和顶面、试摆近景实际可见', visibility.length === 3 && visibility.every(s => s.pixelVisibility.clearPixels >= 100 && s.pixelVisibility.maxChannelDifference >= 40), visibility.map(s => ({ file: s.file, ...s.pixelVisibility })))
      // Do not hide or change the pre-existing whole sponge to manufacture a passing preview top.
      const top = finalShots.find(s => /preview-top/.test(s.file))
      const [oldTop, newTop] = await Promise.all([Jimp.read(path.join(out, 'before-preview-top.png')), Jimp.read(path.join(out, 'after-preview-top.png'))])
      let channelDifferences = null
      if (oldTop.bitmap.width === newTop.bitmap.width && oldTop.bitmap.height === newTop.bitmap.height) {
        channelDifferences = 0
        for (let i = 0; i < oldTop.bitmap.data.length; i++) if (oldTop.bitmap.data[i] !== newTop.bitmap.data[i]) channelDifferences++
      }
      report.existingLimitations = [{ item: 'N8 preview cake structure', view: top.file,
        visibleCookiePixels: top.pixelVisibility.clearPixels, beforeAfterChannelDifferences: channelDifferences,
        status: 'Not passed: existing whole sponge occludes filling in this inspection view; unchanged from baseline. Not repaired under N2 authorization.' }]
      check('普通视角绘制调用不超过100', report.shots.filter(s => /normal|empty/.test(s.file)).every(s => s.drawCalls <= 100), report.shots.filter(s => /normal|empty/.test(s.file)).map(s => ({ file: s.file, calls: s.drawCalls })))
    }
    check('无运行异常', report.exceptions.length === 0, report.exceptions)
  } catch (e) { report.error = { message: e.message, stack: e.stack }; process.exitCode = 1 }
  finally {
    if (backup) try { report.storageRestore = await restoreVerificationStorage(m, backup) } catch (e) { report.storageRestore = { restored: false, error: e.message }; process.exitCode = 1 }
    report.sourceUnchangedDuringRun = initialHash === sourceHash()
    write(prefix + '-live.json', report)
    await m.disconnect()
    console.log(JSON.stringify({ mode: prefix, passed: report.checks.filter(c => c.pass).length, total: report.checks.length, shots: report.shots.length, exceptions: report.exceptions.length, restore: report.storageRestore, sourceUnchanged: report.sourceUnchangedDuringRun, error: report.error }))
  }
})().catch(e => { console.error(e.stack); process.exitCode = 1 })
