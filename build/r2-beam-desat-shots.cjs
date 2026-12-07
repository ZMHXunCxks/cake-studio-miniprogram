// R2 候选方案出图：给梁/檐口**单独一份去饱和贴图副本**，不影响顶面与货架等共用木纹的物体。
// 根因：木纹贴图本身饱和度 0.841，ACES + 暖光下材质乘色几乎无效（实测 B×8 饱和度仅 0.851→0.764）。
// 做法：运行时克隆贴图并做去饱和，只赋给梁与檐口；顶面保持原贴图。不落盘、不改源码，跑完恢复。
// 用法：node build/r2-beam-desat-shots.cjs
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

// 档位：贴图去饱和比例 + 材质乘色。c0 = 现状（共享原贴图 + [1.14,0.95,0.78]）。
// 单靠贴图去饱和只到 0.797（材质乘色还在加饱和），故组合两者。
// 用户在 c0–c3 四档后要求「再淡一点」，故追加 c4/c5 并检查是否发灰。
const PLANS = [
  { key: 'c0', label: '现状 饱和0.851', amount: 0, rgb: [1.14, 0.95, 0.78] },
  { key: 'c3', label: '贴图-60% + 乘色[1.00,1.00,1.00]', amount: 0.60, rgb: [1.00, 1.00, 1.00] },
  { key: 'c4', label: '贴图-75% + 乘色[1.00,1.00,1.00]', amount: 0.75, rgb: [1.00, 1.00, 1.00] },
  { key: 'c5', label: '贴图-88% + 乘色[1.00,1.00,1.00]', amount: 0.88, rgb: [1.00, 1.00, 1.00] }
]

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(600)

    const info = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const find = name => { let hit = null; p.scene.traverse(o => { if (o.name === name) hit = o }); return hit }
      const beams = [0, 1, 2].map(i => find('ceiling-beam-' + i))
      const cornices = [0, 1, 2, 3].map(i => find('ceiling-cornice-' + i))
      const beamMat = beams[0].material
      const corniceMat = cornices[0].material
      const shared = beamMat.map
      const src = shared.image
      const g = src.getContext('2d')
      const id = g.getImageData(0, 0, src.width, src.height)
      const orig = id.data.slice()
      // 独立 canvas，承载去饱和后的贴图副本
      const own = document.createElement('canvas')
      own.width = src.width; own.height = src.height
      const og = own.getContext('2d')
      p._r2 = { beams, cornices, beamMat, corniceMat, shared, own, og, id, orig, src,
        savedBeam: beamMat.color.toArray(), savedCornice: corniceMat.color.toArray() }
      p._r2.setCamera = mode => {
        const V = p.camera.position.constructor
        p.cameraPhase = p.data.phase
        p.cameraMove = null
        if (mode === 'default') { p.frameWork(false); return }
        if (mode === 'lookup') { p.camera.position.set(0.4, 1.25, 1.15); p.camera.lookAt(new V(-0.2, 2.75, -0.6)) }
        else if (mode === 'corner') { p.camera.position.set(-1.6, 1.2, 2.0); p.camera.lookAt(new V(0.9, 2.8, -0.9)) }
        p.yaw = p.camera.rotation.y; p.pitch = p.camera.rotation.x; p.camera.updateMatrixWorld(true)
      }
      // 生成去饱和副本并只赋给梁/檐口，同时设材质乘色；amount=0 且 rgb 未给时恢复原状
      p._r2.apply = (amount, rgb) => {
        const n = p._r2
        if (rgb) {
          n.beamMat.color.setRGB(rgb[0], rgb[1], rgb[2])
          n.corniceMat.color.setRGB(rgb[0], rgb[1], rgb[2])
        } else {
          n.beamMat.color.setRGB(n.savedBeam[0], n.savedBeam[1], n.savedBeam[2])
          n.corniceMat.color.setRGB(n.savedCornice[0], n.savedCornice[1], n.savedCornice[2])
        }
        if (amount === 0) {
          n.beamMat.map = n.shared; n.corniceMat.map = n.shared
          n.beamMat.needsUpdate = true; n.corniceMat.needsUpdate = true
          return
        }
        const d = n.id.data, o = n.orig
        for (let i = 0; i < d.length; i += 4) {
          const r = o[i], gg = o[i + 1], b = o[i + 2]
          const lum = 0.299 * r + 0.587 * gg + 0.114 * b
          d[i] = r + (lum - r) * amount
          d[i + 1] = gg + (lum - gg) * amount
          d[i + 2] = b + (lum - b) * amount
        }
        n.og.putImageData(n.id, 0, 0)
        if (!n.tex) {
          n.tex = new n.shared.constructor(n.own)
          n.tex.colorSpace = n.shared.colorSpace
          n.tex.wrapS = n.shared.wrapS; n.tex.wrapT = n.shared.wrapT
          n.tex.repeat.copy(n.shared.repeat); n.tex.offset.copy(n.shared.offset)
        }
        n.tex.needsUpdate = true
        n.beamMat.map = n.tex; n.corniceMat.map = n.tex
        n.beamMat.needsUpdate = true; n.corniceMat.needsUpdate = true
      }
      let r = 0, gg = 0, b = 0, n = 0
      for (let i = 0; i < orig.length; i += 4 * 97) { r += orig[i]; gg += orig[i + 1]; b += orig[i + 2]; n++ }
      const avg = [r / n, gg / n, b / n]
      return {
        texSize: [src.width, src.height],
        texAvg: avg.map(v => +v.toFixed(1)),
        texSat: +((Math.max(...avg) - Math.min(...avg)) / Math.max(...avg)).toFixed(3),
        ceilingSharesTex: find('ceiling').material.map === shared
      }
    })
    console.log('原贴图', JSON.stringify(info))

    for (const plan of PLANS) {
      await m.evaluate((a, rgb) => getCurrentPages().pop()._r2.apply(a, rgb), plan.amount, plan.rgb)
      for (const mode of ['lookup', 'corner', 'default']) {
        await m.evaluate(mode => getCurrentPages().pop()._r2.setCamera(mode), mode)
        await wait(350)
        await shot(m, `${plan.key}-${mode}`)
      }
      console.log(plan.key, 'done')
    }

    const check = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const n = p._r2
      n.apply(0, null)
      const find = name => { let hit = null; p.scene.traverse(o => { if (o.name === name) hit = o }); return hit }
      return {
        beamMapRestored: n.beamMat.map === n.shared,
        corniceMapRestored: n.corniceMat.map === n.shared,
        beamColorRestored: n.beamMat.color.toArray().every((v, i) => Math.abs(v - n.savedBeam[i]) < 1e-6),
        corniceColorRestored: n.corniceMat.color.toArray().every((v, i) => Math.abs(v - n.savedCornice[i]) < 1e-6),
        ceilingUntouched: find('ceiling').material.map === n.shared
      }
    })
    console.log('恢复自检', JSON.stringify(check))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
