// 第三轮验证：切片不再崩、烤箱变亮明显、按住不动连续挤花
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')
const log = {}

async function settle(m) {
  for (let i = 0; i < 60; i++) {
    const busy = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true); return true }
      return false
    })
    if (!busy) break
    await wait(200)
  }
  await wait(300)
}

async function fixCam(m, mode) {
  await m.evaluate((mode) => {
    const p = getCurrentPages().pop()
    const V = p.camera.position.constructor
    p.cameraPhase = p.data.phase
    p.cameraMove = null
    p.frameWork(false)
    if (mode === 'oven') {
      const wp = p.oven.group.getWorldPosition(new V())
      p.camera.position.set(wp.x - 0.16, wp.y + 0.34, wp.z + 0.66)
      p.camera.lookAt(new V(wp.x - 0.02, wp.y + 0.10, wp.z + 0.14))
    } else {
      const wp = p.cake.getWorldPosition(new V())
      p.camera.position.set(wp.x + 0.10, wp.y + 0.34, wp.z + 0.40)
      p.camera.lookAt(new V(wp.x, wp.y + 0.06, wp.z))
    }
    p.yaw = p.camera.rotation.y
    p.pitch = p.camera.rotation.x
    p.camera.updateMatrixWorld(true)
  }, mode)
  await wait(250)
}

;(async () => {
  const m = await connect()
  try {
    // ================= 1. 切片 =================
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (typeof p.applyOrder === 'function') p.applyOrder()
      else if (typeof p.syncOrderOptions === 'function') p.syncOrderOptions()
    })
    await wait(500)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    await fixCam(m, 'cake')

    const cuts = []
    for (let n = 1; n <= 2; n++) {
      await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
      for (let i = 0; i < 60; i++) {
        const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
        if (ok) break
        await wait(150)
      }
      await wait(2500)
      await shotScene(m, path.join(out, `cut${n}-mid.png`))
      await wait(1500)
      const st = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          renderPaused: p.data.renderPaused,
          error: p.lastRenderError || null,
          cutting: p.data.cutting,
          sliceCount: p.data.sliceCount,
          phase: p.data.phase
        }
      })
      cuts.push(Object.assign({ cut: n }, st))
      console.log('切片', n, JSON.stringify(st))
      await shotScene(m, path.join(out, `cut${n}-done.png`))
      await settle(m)
    }
    log.cuts = cuts

    // ================= 2. 烤箱 =================
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.startBaking() })
    const t0 = Date.now()
    const oven = []
    for (const [ms, tag] of [[150, '000'], [1300, '025'], [2600, '050'], [3900, '075'], [4800, '100']]) {
      const remain = t0 + ms - Date.now()
      if (remain > 0) await wait(remain)
      const info = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const x = p._ovenExtras
        return {
          glow: p.oven.glowMat.color.getHexString(),
          lamp: p.oven.lampMat.color.getHexString(),
          glass: x && x.glassMat ? +x.glassMat.opacity.toFixed(3) : null,
          halo: x ? +x.halo.material.opacity.toFixed(3) : null,
          pool: x ? +x.pool.material.opacity.toFixed(3) : null
        }
      })
      await shotScene(m, path.join(out, `oven-default-${tag}.png`))
      await fixCam(m, 'oven')
      await shotScene(m, path.join(out, `oven-close-${tag}.png`))
      oven.push(Object.assign({ ms, tag }, info))
      console.log('烤箱', tag, JSON.stringify(info))
    }
    log.oven = oven

    // ================= 3. 按住不动连续挤花 =================
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.cake.visible = true; p.sponge.visible = true
      p.pan.visible = false; if (p.panBottom) p.panBottom.visible = false
      p.advancePhase({ phase: 'pipe', stages: p.buildStagesFor('pipe') }, '挤花')
    })
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.outer.top.ridge.visible = true
      p.outer.top.smooth.visible = true
      p.outer.side.ridge.visible = true
      p.outer.side.smooth.visible = true
      if (p.outer.lip) p.outer.lip.visible = true
      Object.keys(p.asmMasks || {}).forEach(k => {
        const mk = p.asmMasks[k]
        mk.ctx.fillStyle = '#fff'
        mk.ctx.fillRect(0, 0, mk.w, mk.h)
        mk.tex.needsUpdate = true
      })
    })
    await wait(500)
    await fixCam(m, 'cake')
    const pt = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      p.outer.top.smooth.updateMatrixWorld(true)
      const c = p.outer.top.smooth.getWorldPosition(new V())
      const w = new V(c.x + 0.02, c.y, c.z - 0.09)
      const n = w.clone().project(p.camera)
      return { sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
    })
    console.log('按住点', JSON.stringify(pt))
    const count = () => m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        rosettes: p.decoGroup.children.filter(c => c.userData.isRosette).length,
        hold: !!p.pipeHold,
        gesture: p.gesture ? p.gesture.kind : null,
        error: p.lastRenderError || null,
        renderPaused: p.data.renderPaused
      }
    })
    await shotScene(m, path.join(out, 'hold-0-before.png'))
    await m.evaluate((pt) => { getCurrentPages().pop().onTouchStart({ touches: [{ x: pt.sx, y: pt.sy }] }) }, pt)
    const samples = []
    for (const ms of [250, 700, 1200, 1800, 2500]) {
      await wait(ms - (samples.length ? samples[samples.length - 1].ms : 0))
      const c = await count()
      samples.push(Object.assign({ ms }, c))
      console.log('按住', ms + 'ms', JSON.stringify(c))
      await shotScene(m, path.join(out, `hold-${ms}ms.png`))
    }
    await m.evaluate(() => { getCurrentPages().pop().onTouchEnd({ type: 'touchend' }) })
    const atRelease = await count()
    await wait(1200)
    const afterRelease = await count()
    console.log('松手时', JSON.stringify(atRelease), '松手 1.2s 后', JSON.stringify(afterRelease))
    log.hold = { pt, samples, atRelease, afterRelease }

    await shotPage(m, path.join(out, 'hold-page.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
