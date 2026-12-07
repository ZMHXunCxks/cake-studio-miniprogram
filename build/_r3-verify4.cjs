// 第三轮验证 4：按住到挤满是否收敛 + 装饰阶段是否仍正常
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')
const log = {}

async function settle(m) {
  for (let i = 0; i < 80; i++) {
    const busy = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true); return true }
      return false
    })
    if (!busy) break
    await wait(200)
  }
  await wait(400)
}

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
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
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const wp = p.cake.getWorldPosition(new V())
      p.cameraPhase = p.data.phase
      p.cameraMove = null
      p.frameWork(false)
      p.camera.position.set(wp.x + 0.10, wp.y + 0.34, wp.z + 0.40)
      p.camera.lookAt(new V(wp.x, wp.y + 0.06, wp.z))
      p.yaw = p.camera.rotation.y
      p.pitch = p.camera.rotation.x
      p.camera.updateMatrixWorld(true)
    })
    await wait(250)
    const pt = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      p.outer.top.smooth.updateMatrixWorld(true)
      const c = p.outer.top.smooth.getWorldPosition(new V())
      const n = new V(c.x + 0.02, c.y, c.z - 0.09).project(p.camera)
      return { sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
    })
    await m.evaluate((pt) => { getCurrentPages().pop().onTouchStart({ touches: [{ x: pt.sx, y: pt.sy }] }) }, pt)
    const samples = []
    for (let i = 1; i <= 10; i++) {
      await wait(1000)
      const c = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const list = p.decoGroup.children.filter(c => c.userData.isRosette)
        return {
          rosettes: list.length,
          hold: !!p.pipeHold,
          maxRadius: +Math.max(0, ...list.map(r => Math.hypot(r.position.x, r.position.z))).toFixed(4),
          error: p.lastRenderError || null
        }
      })
      samples.push(Object.assign({ t: i }, c))
      console.log('按住', i + 's', JSON.stringify(c))
    }
    await shotScene(m, path.join(out, 'hold-full.png'))
    await m.evaluate(() => { getCurrentPages().pop().onTouchEnd({ type: 'touchend' }) })
    log.holdFull = samples

    // 装饰阶段：点一下放一件
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.resetRosetteMotion(false)
      p.advancePhase({ phase: 'deco', stages: p.buildStagesFor('deco') }, '装饰')
    })
    await settle(m)
    const decoBefore = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const ok = (p.data.decoOptions || []).find(o => o.owned !== false)
      if (ok) p.setData({ decoType: ok.key })
      return { decoType: p.data.decoType, decoCount: p.data.decoCount, phase: p.data.phase }
    })
    const dpt = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      p.outer.top.smooth.updateMatrixWorld(true)
      const c = p.outer.top.smooth.getWorldPosition(new V())
      const n = new V(c.x - 0.06, c.y, c.z - 0.06).project(p.camera)
      return { sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
    })
    await m.evaluate((pt) => {
      const p = getCurrentPages().pop()
      p.onTouchStart({ touches: [{ x: pt.sx, y: pt.sy }] })
      p.onTouchEnd({ type: 'touchend' })
    }, dpt)
    await wait(900)
    const decoAfter = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { decoCount: p.data.decoCount, error: p.lastRenderError || null }
    })
    console.log('装饰前', JSON.stringify(decoBefore), '装饰后', JSON.stringify(decoAfter))
    log.deco = { decoBefore, decoAfter }
    await shotScene(m, path.join(out, 'deco-after.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log4.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
