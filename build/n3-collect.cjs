// N3 investigation only: real meshes/touch/cover handlers, runtime instrumentation, latest save restored.
const fs = require('fs'), path = require('path'), crypto = require('crypto')
const automator = require('./node_modules/miniprogram-automator')
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs')
const out = path.join(__dirname, 'n3-20261206')
const after = process.argv.includes('--after'), prefix = after ? 'after' : 'before'
const write = (name, value) => fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2))
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(m, fn, label) {
  const start = Date.now()
  while (Date.now() - start < 30000) { const value = await m.evaluate(fn); if (value) return value; await wait(100) }
  throw Error('Timeout: ' + label)
}
function hashes() {
  const rows = {}, dir = path.resolve(__dirname, '../miniprogram')
  function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else rows[path.relative(dir, f)] = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex') } }
  walk(dir); return JSON.stringify(rows)
}
async function shot(m, name, diagnostic = '') {
  const data = await m.evaluate(diagnostic => {
    const p = getCurrentPages().pop(), upper = p.slices[1], seam = p.fillings[0].seam
    const target = p.fillings[0].fruits.getWorldPosition(p.bag.position.clone())
    p.cameraMove = null; p.cameraPhase = p.data.phase
    p.camera.position.copy(target).add(target.clone().set(.03, .12, .16)); p.camera.lookAt(target)
    p.yaw = p.camera.rotation.y; p.pitch = p.camera.rotation.x; p.camera.updateMatrixWorld(true)
    const old = [upper.visible, seam.visible, p.slices[2].visible, p.fillings[1].seam.visible, p.bag.visible, p.nozzle.visible, p.spatula.visible]
    if (diagnostic) upper.visible = false
    if (diagnostic === 'upper-and-seam') seam.visible = false
    if (diagnostic === 'all-covers') {
      upper.visible = p.slices[2].visible = seam.visible = p.fillings[1].seam.visible = false
    }
    if (diagnostic) p.bag.visible = p.nozzle.visible = p.spatula.visible = false
    p.contactShadows?.update(); p.webglRenderer.render(p.scene, p.camera)
    const result = { png: p.canvas.toDataURL('image/png'), diagnostic, phase: p.data.phase, drawCalls: p.webglRenderer.info.render.calls, state: p._n3Snapshot() }
    upper.visible = old[0]; seam.visible = old[1]; p.slices[2].visible = old[2]; p.fillings[1].seam.visible = old[3]
    p.bag.visible = old[4]; p.nozzle.visible = old[5]; p.spatula.visible = old[6]
    return result
  }, diagnostic)
  const file = `${prefix}-${name}.png`
  fs.writeFileSync(path.join(out, file), Buffer.from(data.png.split(',')[1], 'base64'))
  delete data.png; return { file: 'build/n3-20261206/' + file, ...data }
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { mode: prefix, method: '每轮从fill1Spread调用生产onSpreadDone进入Fruit，再以实际触摸射线放置。盖层调用生产onNextLayer，采样动画0/270/540ms。循环时仅在内存固定动画采样时钟，另有一轮实际时钟。诊断图临时移开上片/接缝，明确标记，正常图不隐藏。保存计数后在同一场景重做并调用生产restoreCheckpoint验证重建。', trials: [], shots: [], exceptions: [] }
  const initial = hashes(); let backup
  try {
    m.on('exception', error => report.exceptions.push(error))
    report.device = await m.systemInfo()
    backup = await m.evaluate(() => ({ storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])), globalSave: JSON.parse(JSON.stringify(getApp().globalData.save)) }))
    write(prefix + '-storage-before.json', backup)
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets && p.fruitAtlas }, 'scene ready')
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._n3Events = []
      for (const [index, filling] of p.fillings.entries()) {
        const group = filling.fruits, clear = group.clear, remove = group.remove
        group.clear = function () { p._n3Events.push({ action: 'clear', index, phase: p.data.phase }); return clear.call(this) }
        group.remove = function (...children) { p._n3Events.push({ action: 'remove', index, phase: p.data.phase, ids: children.map(c => c.uuid) }); return remove.apply(this, children) }
      }
      p._n3Snapshot = () => ({ phase: p.data.phase, layerBusy: p.data.layerBusy, animations: p.sliceAnims.length,
        groups: p.fillings.map((f, index) => ({ index, uuid: f.fruits.uuid, count: f.fruits.children.length,
          visible: f.fruits.visible, parentUuid: f.fruits.parent.uuid, parentVisible: f.fruits.parent.visible,
          items: f.fruits.children.map(child => ({ uuid: child.uuid, type: child.userData.type, visible: child.visible,
            parentUuid: child.parent.uuid, position: child.position.toArray(), scale: child.scale.toArray() })) })),
        records: JSON.parse(JSON.stringify(p.fruitLayers || [])), events: [...p._n3Events] })
    })
    const types = [['cookie', 10], ['strawberry', 5], ['chocolate', 5], ['jam', 5], ['kiwi', 5]]
    for (const [type, repeats] of types) for (let iteration = 0; iteration < repeats; iteration++) {
      await m.evaluate(async type => {
        const p = getCurrentPages().pop()
        p.onRestart(); p.finishPhaseTransition(true)
        p.checkpoint = { phase: 'fill1Pipe', recipe: p.data.recipe,
          order: { ...p.data.order, fillings: [{ key: type, name: type, count: 1 }] },
          creamLayers: { fill1: 'white', fill2: 'white' }, fruitLayers: [{}, {}] }
        await p.restoreCheckpoint(); await p.initAssembly(); p.finishPhaseTransition(true)
        p._n3Events = []
        p.setData({ fillingOptions: [{ key: type, owned: true }], fruitType: type })
      }, type)
      const trial = { type, iteration, layers: [] }
      for (let layer = 0; layer < 2; layer++) {
        await m.evaluate(({ type, layer }) => {
          const p = getCurrentPages().pop(), spread = layer === 0 ? 'fill1Spread' : 'fill2Spread'
          p.setData({ phase: spread, spreadProgress: 100, appliedCream: 'white', fruitType: type, viewMode: false, viewPanelOpen: false, reworking: false })
          p.fillMask('discSmooth'); p.clearMask('discRidge')
          p.onSpreadDone(); p.finishPhaseTransition(true); p.frameWork(false)
          p.scene.updateMatrixWorld(true)
          const surface = p.fillings[layer].smooth
          const point = surface.localToWorld(p.bag.position.clone().set(0, -.025, 0)).project(p.camera)
          const at = { clientX: p.canvasRect.left + (point.x * .5 + .5) * p.width, clientY: p.canvasRect.top + (-point.y * .5 + .5) * p.height }
          p.onTouchStart({ touches: [at] }); p.onTouchEnd({ type: 'touchend', changedTouches: [at] })
          p.advanceIngredients(Date.now() + 500)
          for (const fruit of p.fillings[layer].fruits.children) fruit.traverse(o => {
            o.geometry?.addEventListener('dispose', () => p._n3Events.push({ action: 'geometry-dispose', layer, uuid: fruit.uuid, phase: p.data.phase }))
          })
        }, { type, layer })
        const beforeCover = await m.evaluate(() => getCurrentPages().pop()._n3Snapshot())
        if (beforeCover.groups[layer].count !== 1) throw Error('Material tap failed: ' + type + '/' + layer)
        if (type === 'cookie' && iteration === 0 && layer === 0) {
          await m.evaluate(() => {
            const p = getCurrentPages().pop(), target = p.fillings[0].fruits.children[0].getWorldPosition(p.bag.position.clone())
            p.cameraMove = null; p.camera.position.copy(target).add(target.clone().set(.03, .12, .16)); p.camera.lookAt(target)
            p.yaw = p.camera.rotation.y; p.pitch = p.camera.rotation.x; p.cameraPhase = p.data.phase; p.camera.updateMatrixWorld(true)
          })
          report.shots.push(await shot(m, 'cookie-before-cover'))
        }
        const begin = await m.evaluate(() => { const p = getCurrentPages().pop(); p.onNextLayer(); return p._n3Snapshot() })
        const middle = await m.evaluate(() => { const p = getCurrentPages().pop(); p.finishPhaseTransition(true); p.advanceLayers(p.sliceAnims[0].start + 270); return p._n3Snapshot() })
        const settled = await m.evaluate(() => { const p = getCurrentPages().pop(); p.advanceLayers(p.sliceAnims[0].start + 540); return p._n3Snapshot() })
        const retained = beforeCover.groups[layer].items.every(item => settled.groups[layer].items.some(next => next.uuid === item.uuid && next.visible === item.visible && next.parentUuid === item.parentUuid))
        trial.layers.push({ layer, beforeCover, begin, middle, settled, retained,
          clearOrDisposeDuringCover: settled.events.filter(e => ['clear', 'remove', 'geometry-dispose'].includes(e.action)) })
        if (type === 'cookie' && iteration === 0 && layer === 0) {
          report.shots.push(await shot(m, 'cookie-after-cover'))
          report.shots.push(await shot(m, 'diagnostic-upper-lifted', 'upper'))
          report.shots.push(await shot(m, 'diagnostic-upper-and-seam-lifted', 'upper-and-seam'))
        }
      }
      const checkpoint = await m.evaluate(() => { const p = getCurrentPages().pop(); p.saveCheckpoint(); return JSON.parse(wx.getStorageSync('cake_studio_checkpoint')) })
      trial.restore = await m.evaluate(async checkpoint => {
        const p = getCurrentPages().pop()
        p.onRestart(); p.finishPhaseTransition(true); p.checkpoint = checkpoint
        await p.restoreCheckpoint(); p.finishPhaseTransition(true)
        return p._n3Snapshot()
      }, checkpoint)
      trial.savedRecords = checkpoint.fruitLayers
      trial.completedLayerModelsRestored = trial.restore.groups.every((g, index) => g.count === Object.values(checkpoint.fruitLayers[index] || {}).reduce((a, b) => a + b, 0))
      if (type === 'cookie' && iteration === 0) report.shots.push(await shot(m, 'restored-filling-diagnostic', 'all-covers'))
      report.trials.push(trial)
      write(prefix + '-collect.json', report)
      if (iteration === repeats - 1) console.log(JSON.stringify({ type, trials: repeats, modelsRetainedAcrossCover: report.trials.filter(t => t.type === type).every(t => t.layers.every(l => l.retained)), restoreMatched: report.trials.filter(t => t.type === type).every(t => t.completedLayerModelsRestored) }))
    }
    // A separate unaccelerated cover proves retention with the production animation/transition clocks.
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true)
      p.checkpoint = { phase: 'fill1Pipe', recipe: p.data.recipe,
        order: { ...p.data.order, fillings: [{ key: 'cookie', name: 'cookie', count: 1 }] },
        creamLayers: { fill1: 'white' }, fruitLayers: [{}, {}] }
      await p.restoreCheckpoint(); await p.initAssembly(); p.finishPhaseTransition(true)
      p._n3Events = []
      p.setData({ phase: 'fill1Spread', spreadProgress: 100, appliedCream: 'white',
        fillingOptions: [{ key: 'cookie', owned: true }], fruitType: 'cookie', viewMode: false })
      p.fillMask('discSmooth'); p.clearMask('discRidge'); p.onSpreadDone(); p.finishPhaseTransition(true); p.frameWork(false)
      const point = p.fillings[0].smooth.localToWorld(p.bag.position.clone().set(.04, -.025, 0)).project(p.camera)
      const at = { clientX: p.canvasRect.left + (point.x * .5 + .5) * p.width, clientY: p.canvasRect.top + (-point.y * .5 + .5) * p.height }
      p.onTouchStart({ touches: [at] }); p.onTouchEnd({ type: 'touchend', changedTouches: [at] })
    })
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.fruitCount === 1 && !p.fruitDrops.length }, 'real-clock fruit settle')
    const naturalStart = await m.evaluate(() => { const p = getCurrentPages().pop(), before = p._n3Snapshot(), start = Date.now(); p.onNextLayer(); return { before, start } })
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.phase === 'fill2Pipe' && !p.data.layerBusy && !p.sliceAnims.length && !p.data.transitionTitle }, 'real-clock cover')
    report.realClock = await m.evaluate(start => { const p = getCurrentPages().pop(); return { elapsedMs: Date.now() - start, settled: p._n3Snapshot() } }, naturalStart.start)
    report.realClock.before = naturalStart.before
    report.realClock.retained = naturalStart.before.groups[0].items[0]?.uuid === report.realClock.settled.groups[0].items[0]?.uuid
    if (!report.realClock.retained) throw Error('Real-clock cover lost object')
    report.summary = { trials: report.trials.length, coverOperations: report.trials.reduce((n, t) => n + t.layers.length, 0),
      coversRetained: report.trials.reduce((n, t) => n + t.layers.filter(l => l.retained).length, 0),
      coverClearDisposeEvents: report.trials.reduce((n, t) => n + t.layers.reduce((a, l) => a + l.clearOrDisposeDuringCover.length, 0), 0),
      restoredCasesMatched: report.trials.filter(t => t.completedLayerModelsRestored).length }
    if (after && (report.summary.coversRetained !== 60 || report.summary.restoredCasesMatched !== 30)) throw Error('N3 retention acceptance failed')
    if (report.exceptions.length) throw Error('Runtime exceptions: ' + report.exceptions.length)
  } catch (error) { report.error = { message: error.message, stack: error.stack }; process.exitCode = 1 }
  finally {
    if (backup) try { report.storageRestore = await restoreVerificationStorage(m, backup) } catch (error) { report.storageRestore = { restored: false, error: error.message }; process.exitCode = 1 }
    report.sourceUnchangedDuringRun = initial === hashes()
    write(prefix + '-collect.json', report)
    if (!after) {
      fs.writeFileSync(path.join(__dirname, 'n3-flake-log.json'), JSON.stringify({ method: report.method, trials: report.trials.filter(t => t.type === 'cookie'), storageRestore: report.storageRestore, summary: report.summary, error: report.error }, null, 2))
      fs.writeFileSync(path.join(__dirname, 'n3-other-toppings.json'), JSON.stringify({ method: report.method, trials: report.trials.filter(t => t.type !== 'cookie'), storageRestore: report.storageRestore, error: report.error }, null, 2))
    }
    await m.disconnect()
    console.log(JSON.stringify({ mode: prefix, summary: report.summary, exceptions: report.exceptions.length, restore: report.storageRestore, sourceUnchanged: report.sourceUnchangedDuringRun, error: report.error }))
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1 })
