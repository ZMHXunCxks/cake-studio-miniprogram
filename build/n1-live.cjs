// N1 runtime evidence. Only in-memory fixture/clock control; latest storage restored in finally.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const automator = require('./node_modules/miniprogram-automator')
const Jimp = require('./node_modules/jimp')
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs')
const dir = path.join(__dirname, 'n1-20261206')
const baseline = process.argv.includes('--baseline')
const prefix = baseline ? 'before' : 'after'
fs.mkdirSync(dir, { recursive: true })
const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2))
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(m, fn, label) {
  const start = Date.now()
  while (Date.now() - start < 30000) {
    if (await m.evaluate(fn)) return
    await wait(100)
  }
  throw new Error('Timeout: ' + label)
}
function hashes() {
  const root = path.resolve(__dirname, '../miniprogram')
  function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
      const file = path.join(dir, e.name)
      return e.isDirectory() ? walk(file) : [[path.relative(root, file), crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]]
    })
  }
  return walk(root)
}
async function shot(m, name) {
  const data = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    const traces = []
    p.cake.traverse(o => {
      if (!/cut.*(trace|mark|seam)|slice.*(trace|mark)/i.test(o.name)) return
      const attr = o.geometry?.attributes.position
      const count = Math.min(attr?.count || 0, o.geometry?.drawRange.count || 0)
      const bounds = { minX: null, maxX: null, minY: null, maxY: null, minZ: null, maxZ: null }
      for (let i = 0; i < count; i++) {
        for (const [axis, value] of [['X', attr.getX(i)], ['Y', attr.getY(i)], ['Z', attr.getZ(i)]]) {
          bounds['min' + axis] = bounds['min' + axis] === null ? value : Math.min(bounds['min' + axis], value)
          bounds['max' + axis] = bounds['max' + axis] === null ? value : Math.max(bounds['max' + axis], value)
        }
      }
      traces.push({ name: o.name, visible: o.visible, type: o.type, drawRange: o.geometry?.drawRange, bounds,
        position: o.position.toArray(), scale: o.scale.toArray(), userData: o.userData })
    })
    return { png: p.canvas.toDataURL('image/png'), phase: p.data.phase, sliceCount: p.data.sliceCount,
      cutting: p.data.cutting, elapsed: p._n1Elapsed, knife: p.serrated.position.toArray(),
      spongeVisible: p.sponge.visible, remainderVisible: p.remainder.visible,
      slices: p.slices.map(s => ({ visible: s.visible, position: s.position.toArray(), parent: s.parent === p.cake ? 'cake' : 'scene' })),
      traces, drawCalls: p.webglRenderer.info.render.calls, canvas: { width: p.canvas.width, height: p.canvas.height },
      camera: { position: p.camera.position.toArray(), quaternion: p.camera.quaternion.toArray() } }
  })
  const file = `${prefix}-${name}.png`
  fs.writeFileSync(path.join(dir, file), Buffer.from(data.png.split(',')[1], 'base64'))
  delete data.png
  data.file = 'build/n1-20261206/' + file
  return data
}
async function visiblePixels(m, sample) {
  const png = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    const visible = p.cutTrace?.visible
    if (p.cutTrace) p.cutTrace.visible = false
    p.webglRenderer.render(p.scene, p.camera)
    const png = p.canvas.toDataURL('image/png')
    if (p.cutTrace) p.cutTrace.visible = visible
    p.webglRenderer.render(p.scene, p.camera)
    return png
  })
  const controlFile = sample.file.replace(/\.png$/, '-no-trace.png')
  fs.writeFileSync(path.resolve(__dirname, '..', controlFile), Buffer.from(png.split(',')[1], 'base64'))
  const [image, control] = await Promise.all([Jimp.read(path.resolve(__dirname, '..', sample.file)), Jimp.read(path.resolve(__dirname, '..', controlFile))])
  let changed = 0
  let peak = 0
  for (let i = 0; i < image.bitmap.data.length; i += 4) {
    let difference = 0
    for (let c = 0; c < 3; c++) difference = Math.max(difference, Math.abs(image.bitmap.data[i + c] - control.bitmap.data[i + c]))
    if (difference > 0) changed++
    peak = Math.max(peak, difference)
  }
  return { changedPixels: changed, maxChannelDifference: peak, controlFile }
}
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { mode: prefix, method: 'Real production scene and onSliceTap/advanceCut. Deterministic sampling pins only the animation clock in memory; percentages refer to 650–2050ms saw interval. WebGL images are exported from the real canvas, without paint-over.', samples: [], checks: [], exceptions: [] }
  let backup
  const sourceBefore = hashes()
  try {
    m.on('exception', e => report.exceptions.push(e))
    report.device = await m.systemInfo()
    backup = await m.evaluate(() => ({ storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])), globalSave: JSON.parse(JSON.stringify(getApp().globalData.save)) }))
    write(prefix + '-storage-before.json', backup)
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.bag && p.kitchenAssets }, 'ready')
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart()
      p.finishPhaseTransition(true)
      p.checkpoint = { phase: 'slice', sliceCount: 0, recipe: p.data.recipe, order: p.data.order }
      await p.restoreCheckpoint()
      await p.initAssembly()
      p.finishPhaseTransition(true)
      p.frameWork(false)
      p._n1NativeAdvance = p.advanceCut
      p._n1Elapsed = 0
      p.advanceCut = function () { if (this.cutMotion) this._n1NativeAdvance.call(this, this.cutMotion.start + this._n1Elapsed) }
    })
    report.defaultView = await shot(m, 'slice-start')
    for (let cut = 1; cut <= 2; cut++) {
      await m.evaluate(async () => { const p = getCurrentPages().pop(); p.finishPhaseTransition(true); p._n1Elapsed = 0; await p.onSliceTap() })
      for (const progress of [.25, .6, 1]) {
        await m.evaluate(progress => { const p = getCurrentPages().pop(); p._n1Elapsed = 650 + progress * 1400; p.advanceCut(); p.scene.updateMatrixWorld(true) }, progress)
        const sample = await shot(m, `cut${cut}-${progress * 100}`)
        sample.cut = cut
        sample.progress = progress
        if (!baseline) sample.visibility = await visiblePixels(m, sample)
        report.samples.push(sample)
        if (!baseline && process.argv.includes('--ui-screens') && cut === 1) await m.screenshot({ path: path.join(dir, `after-cut1-${progress * 100}-screen.png`) })
      }
      await m.evaluate(() => { const p = getCurrentPages().pop(); p._n1Elapsed = 3399; p.advanceCut() })
      report.samples.push({ ...(await shot(m, `cut${cut}-parked`)), cut, progress: 'parked-before-completion' })
      await m.evaluate(() => { const p = getCurrentPages().pop(); p._n1Elapsed = 3400; p.advanceCut(); p.finishPhaseTransition(true) })
      await wait(100)
      report.samples.push({ ...(await shot(m, `cut${cut}-finished`)), cut, progress: 'finished' })
    }
    report.finalState = await m.evaluate(() => { const p = getCurrentPages().pop(); return { phase: p.data.phase, sliceCount: p.data.sliceCount, cutting: p.data.cutting } })
    if (report.finalState.phase !== 'fill1Pipe' || report.finalState.sliceCount !== 2) throw Error('Original two-cut transition changed')
    report.checks.push({ name: '两刀后原阶段转换', pass: true })
    if (!baseline) {
      for (const cut of [1, 2]) {
        const samples = report.samples.filter(s => s.cut === cut && typeof s.progress === 'number')
        const present = samples.every(s => s.traces.some(t => t.visible && t.drawRange.count > 0))
        if (!present) throw Error('Cut ' + cut + ' missing visible growing trace')
        const counts = samples.map(s => s.traces.find(t => t.visible).drawRange.count)
        const growing = counts[0] < counts[1] && counts[1] < counts[2]
        if (!growing) throw Error('Cut ' + cut + ' trace does not grow: ' + counts.join(','))
        report.checks.push({ name: '第' + cut + '刀切痕逐步增长', pass: true, counts })
        const pixels = samples.map(s => s.visibility.changedPixels)
        if (!(pixels[0] > 0 && pixels[1] > pixels[0] && pixels[2] > pixels[1])) throw Error('Cut ' + cut + ' trace does not visibly grow: ' + pixels.join(','))
        report.checks.push({ name: '第' + cut + '刀切痕实际像素可见且增长', pass: true, pixels })
      }
      const before = JSON.parse(fs.readFileSync(path.join(dir, 'before-live.json'), 'utf8'))
      const unchanged = report.samples.filter(s => typeof s.progress === 'string').every(s => {
        const old = before.samples.find(b => b.cut === s.cut && b.progress === s.progress)
        return JSON.stringify(s.slices) === JSON.stringify(old.slices) && s.sliceCount === old.sliceCount && s.phase === old.phase
      })
      if (!unchanged) throw Error('Final slicing geometry or phase differs from baseline')
      report.checks.push({ name: '两刀移片及最终状态与修改前相同', pass: true })
      report.checkpointCases = []
      for (const count of [0, 1]) {
        const row = await m.evaluate(async count => {
          const p = getCurrentPages().pop()
          p.onRestart()
          p.finishPhaseTransition(true)
          p.checkpoint = { phase: 'slice', sliceCount: count, recipe: p.data.recipe, order: p.data.order }
          await p.restoreCheckpoint()
          p.frameWork(false)
          p._n1Elapsed = 0
          await p.onSliceTap()
          p._n1Elapsed = 1490
          p.advanceCut()
          const shown = !!p.cutTrace?.visible
          p.saveCheckpoint()
          const saved = JSON.parse(wx.getStorageSync('cake_studio_checkpoint'))
          const expectedKeys = ['phase', 'recipe', 'eggsLeft', 'sliceCount', 'turnSpeed', 'creamLayers', 'fruitLayers', 'coatCoverage', 'order']
          p.cancelCut()
          return { count, restoredCount: p.data.sliceCount, storedCount: saved.sliceCount,
            traceShownDuringCut: shown, traceHiddenAfterCancel: !p.cutTrace?.visible,
            storedKeys: Object.keys(saved), noNewStoredFields: Object.keys(saved).every(k => expectedKeys.includes(k)),
            cuttingAfterCancel: p.data.cutting, motionAfterCancel: !!p.cutMotion,
            spongeVisible: p.sponge.visible, remainderVisible: p.remainder.visible, topSliceVisible: p.slices[2].visible }
        }, count)
        report.checkpointCases.push(row)
        if (row.restoredCount !== count || row.storedCount !== count || !row.noNewStoredFields || !row.traceShownDuringCut || !row.traceHiddenAfterCancel || row.cuttingAfterCancel || row.motionAfterCancel) throw Error('Checkpoint/cancel changed: ' + JSON.stringify(row))
        report.checks.push({ name: 'sliceCount=' + count + '旧断点、过程保存与取消', pass: true })
      }
      const reset = await m.evaluate(async () => {
        const p = getCurrentPages().pop()
        p.finishPhaseTransition(true)
        await p.onSliceTap()
        p._n1Elapsed = 1490
        p.advanceCut()
        p.onRestart()
        p.finishPhaseTransition(true)
        return { phase: p.data.phase, visible: p.cutTrace?.visible, cutting: p.data.cutting, motion: !!p.cutMotion }
      })
      if (reset.visible || reset.cutting || reset.motion || reset.phase !== 'weigh') throw Error('Restart left trace: ' + JSON.stringify(reset))
      report.checks.push({ name: '切割中重启不残留切痕', pass: true })
      await m.evaluate(async () => {
        const p = getCurrentPages().pop()
        p.checkpoint = { phase: 'slice', sliceCount: 0, recipe: p.data.recipe, order: p.data.order }
        await p.restoreCheckpoint()
        p.frameWork(false)
        p._n1RealFrames = []
        p.advanceCut = function (now) {
          const motion = this.cutMotion
          if (!motion) return
          this._n1NativeAdvance.call(this, now)
          this._n1RealFrames.push({ elapsed: now - motion.start, visible: !!this.cutTrace?.visible,
            count: this.cutTrace?.geometry.drawRange.count || 0, sliceCount: this.data.sliceCount })
        }
        await p.onSliceTap()
      })
      await until(m, () => { const p = getCurrentPages().pop(); return p.data.sliceCount === 1 && !p.data.cutting && !p.cutMotion && !p.data.transitionTitle }, 'unaccelerated real-clock cut')
      report.realClock = await m.evaluate(() => { const p = getCurrentPages().pop(); return { frames: p._n1RealFrames,
        phase: p.data.phase, sliceCount: p.data.sliceCount, traceHidden: !p.cutTrace?.visible } })
      if (!report.realClock.traceHidden || report.realClock.phase !== 'slice' || report.realClock.sliceCount !== 1 || !report.realClock.frames.some(f => f.visible && f.elapsed > 650 && f.elapsed < 2050)) throw Error('Real-clock cut failed')
      report.checks.push({ name: '原始真实时钟下切痕出现且单刀正常结束', pass: true,
        frames: report.realClock.frames.length, lastElapsed: report.realClock.frames.at(-1)?.elapsed })
    }
    if (report.exceptions.length) throw Error('Runtime exceptions: ' + report.exceptions.length)
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    process.exitCode = 1
  } finally {
    if (backup) {
      try { report.storageRestore = await restoreVerificationStorage(m, backup) }
      catch (e) { report.storageRestore = { restored: false, error: e.message }; process.exitCode = 1 }
    }
    report.sourceUnchangedDuringRun = JSON.stringify(sourceBefore) === JSON.stringify(hashes())
    write(prefix + '-live.json', report)
    await m.disconnect()
    console.log(JSON.stringify({ mode: prefix, samples: report.samples.length, finalState: report.finalState, exceptions: report.exceptions.length, restore: report.storageRestore, error: report.error }))
  }
})().catch(e => { console.error(e.stack); process.exitCode = 1 })
