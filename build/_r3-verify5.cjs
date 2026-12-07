// 第三轮验证 5：干净状态下装饰阶段点放是否正常（排除被前面奶油花挤掉的可能）
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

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
      p.advancePhase({ phase: 'deco', stages: p.buildStagesFor('deco') }, '装饰')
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
      const ok = (p.data.decoOptions || []).find(o => o.owned !== false)
      if (ok) p.setData({ decoType: ok.key })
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
    const res = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      p.outer.top.smooth.updateMatrixWorld(true)
      const c = p.outer.top.smooth.getWorldPosition(new V())
      const n = new V(c.x - 0.06, c.y, c.z - 0.06).project(p.camera)
      const pt = { sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
      const direct = p.finishingTouch(pt, false)
      p.onTouchStart({ touches: [{ x: pt.sx, y: pt.sy }] })
      const gesture = p.gesture ? p.gesture.kind : null
      p.onTouchEnd({ type: 'touchend' })
      return { pt, direct, gesture, decoType: p.data.decoType, decoCount: p.data.decoCount, children: p.decoGroup.children.length }
    })
    console.log('装饰点放', JSON.stringify(res))
    await wait(900)
    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { decoCount: p.data.decoCount, children: p.decoGroup.children.length, error: p.lastRenderError || null }
    })
    console.log('装饰点放后', JSON.stringify(after))
    await shotScene(m, path.join(out, 'deco-clean.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
