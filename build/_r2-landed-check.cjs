// R2 落地验证：确认源码改完后梁/檐口确实用上去饱和副本、顶面未受影响、饱和度达到目标。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'r2-20261207/beam-desat')
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(120) }
  throw Error('Timeout: ' + label)
}
async function shot(m, name) {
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
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(800)
    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const find = name => { let hit = null; p.scene.traverse(o => { if (o.name === name) hit = o }); return hit }
      const beams = [0, 1, 2].map(i => find('ceiling-beam-' + i))
      const cornices = [0, 1, 2, 3].map(i => find('ceiling-cornice-' + i))
      const ceiling = find('ceiling')
      const shared = p._unifiedTextures && p._unifiedTextures.wood
      const beamWood = p._unifiedTextures && p._unifiedTextures.beamWood
      p._r2 = { beams, cornices, ceiling }
      p._r2.setCamera = mode => {
        const V = p.camera.position.constructor
        p.cameraPhase = p.data.phase
        p.cameraMove = null
        if (mode === 'default') { p.frameWork(false); return }
        if (mode === 'lookup') { p.camera.position.set(0.4, 1.25, 1.15); p.camera.lookAt(new V(-0.2, 2.75, -0.6)) }
        else if (mode === 'corner') { p.camera.position.set(-1.6, 1.2, 2.0); p.camera.lookAt(new V(0.9, 2.8, -0.9)) }
        p.yaw = p.camera.rotation.y; p.pitch = p.camera.rotation.x; p.camera.updateMatrixWorld(true)
      }
      // 统计全场景有多少物体用了去饱和副本、多少用共享贴图
      let desat = 0, shared_ = 0
      const desatNames = []
      p.scene.traverse(o => {
        if (!o.isMesh || !o.material || !o.material.map) return
        if (o.material.map === beamWood) { desat++; desatNames.push(o.name) }
        else if (o.material.map === shared) shared_++
      })
      return {
        beamUsesDesat: beams.every(b => b.material.map === beamWood),
        corniceUsesDesat: cornices.every(c => c.material.map === beamWood),
        ceilingUsesShared: ceiling.material.map === shared,
        beamWoodExists: !!beamWood,
        beamColor: beams[0].material.color.toArray(),
        desatObjectCount: desat,
        desatObjects: desatNames,
        sharedObjectCount: shared_
      }
    })
    console.log('落地自检', JSON.stringify(info, null, 1))
    for (const mode of ['lookup', 'corner', 'default']) {
      await m.evaluate(mode => getCurrentPages().pop()._r2.setCamera(mode), mode)
      await wait(350)
      await shot(m, 'landed-' + mode)
    }
    console.log('已出落地截图')
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
