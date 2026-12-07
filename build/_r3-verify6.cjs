// 第三轮验证 6：挤满奶油花后装饰仍能摆，且压在花上会垫高不穿模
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
    // 按住直到挤满
    await m.evaluate((pt) => { getCurrentPages().pop().onTouchStart({ touches: [{ x: pt.sx, y: pt.sy }] }) }, pt)
    await wait(5000)
    await m.evaluate(() => { getCurrentPages().pop().onTouchEnd({ type: 'touchend' }) })
    await wait(1200)
    const piped = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { rosettes: p.decoGroup.children.filter(c => c.userData.isRosette).length, hold: !!p.pipeHold }
    })
    console.log('挤花后', JSON.stringify(piped))

    // 进入装饰
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.resetRosetteMotion(false)
      p.advancePhase({ phase: 'deco', stages: p.buildStagesFor('deco') }, '装饰')
    })
    await settle(m)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const ok = (p.data.decoOptions || []).find(o => o.owned !== false)
      if (ok) p.setData({ decoType: ok.key })
    })
    await wait(400)

    // 取一朵花的屏幕坐标（点它正中心），再取一个远离花的空位。
    // 用页面自己的 spotBlockReason 过滤，保证候选点不落在写字通道或蛋糕外。
    const targets = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const list = p.decoGroup.children.filter(c => c.userData.isRosette)
      const toScreen = (w) => {
        const n = w.clone().project(p.camera)
        return { sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }
      }
      const probe = (x, z) => p.spotBlockReason(new V(x, .153, z))
      const reasons = {}
      const pick = list.find(r => {
        const why = probe(r.position.x, r.position.z)
        reasons[why || 'OK'] = (reasons[why || 'OK'] || 0) + 1
        return why === ''
      })
      const onFlower = pick ? toScreen(pick.getWorldPosition(new V())) : null
      // 空位：直接在屏幕空间扫点，用真实射线求交 + 页面自己的判定，保证点下去一定有效
      let clear = null, clearInfo = null
      for (let y = 40; y < p.height - 40 && !clear; y += 14) {
        for (let x = 40; x < p.width - 40 && !clear; x += 14) {
          const hit = p.finishingHit({ x, y })
          if (!hit) continue
          const local = p.decoGroup.worldToLocal(hit.point.clone())
          if (p.spotBlockReason(local) !== '') continue
          const d = Math.min(...list.map(item => Math.hypot(item.position.x - local.x, item.position.z - local.z)))
          if (d < 0.05) continue
          clear = { sx: x, sy: y }
          clearInfo = { local: [local.x, local.y, local.z].map(v => +v.toFixed(4)), nearestFlower: +d.toFixed(4) }
        }
      }
      return { onFlower, clear, clearInfo, flowerCount: list.length, reasons }
    })
    console.log('目标点', JSON.stringify(targets))

    const tap = (t) => m.evaluate((t) => {
      const p = getCurrentPages().pop()
      p.onTouchStart({ touches: [{ x: t.sx, y: t.sy }] })
      p.onTouchEnd({ type: 'touchend' })
      return { decoCount: p.data.decoCount, children: p.decoGroup.children.filter(c => c.userData.isDecoration).length }
    }, t)

    const r1 = await tap(targets.onFlower)
    await wait(900)
    const lifted = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const items = p.decoGroup.children.filter(c => c.userData.isDecoration)
      const item = items[items.length - 1]
      const flowers = p.decoGroup.children.filter(c => c.userData.isRosette)
      const near = flowers.map(f => ({ d: Math.hypot(f.position.x - item.position.x, f.position.z - item.position.z), y: f.position.y }))
        .sort((a, b) => a.d - b.d)[0]
      return {
        itemY: +item.position.y.toFixed(4),
        nearestFlowerDist: +near.d.toFixed(4),
        nearestFlowerY: +near.y.toFixed(4),
        liftedBy: +(item.position.y - (near.y - .0006 - .0012)).toFixed(4)
      }
    })
    console.log('点在花上', JSON.stringify(r1), JSON.stringify(lifted))
    await shotScene(m, path.join(out, 'deco-on-flower.png'))

    const r2 = await tap(targets.clear)
    await wait(900)
    console.log('点在空位', JSON.stringify(r2))
    const dbg = await m.evaluate((t) => {
      const p = getCurrentPages().pop()
      const hit = p.finishingHit({ x: t.sx, y: t.sy })
      if (!hit) return { hit: false, width: p.width, height: p.height }
      const local = p.decoGroup.worldToLocal(hit.point.clone())
      return {
        hit: true,
        local: [local.x, local.y, local.z].map(v => +v.toFixed(4)),
        reason: p.spotBlockReason(local),
        width: p.width, height: p.height,
        decoType: p.data.decoType,
        optionOk: p.data.decoOptions.some(o => o.key === p.data.decoType && o.owned !== false)
      }
    }, targets.clear)
    console.log('空位诊断', JSON.stringify(dbg))
    await shotScene(m, path.join(out, 'deco-on-clear.png'))

    // 同一位置再点一次：装饰之间仍应被拦
    const r3 = await tap(targets.clear)
    console.log('重复点同一处', JSON.stringify(r3))
    log.piped = piped
    log.targets = targets
    log.onFlower = { r1, lifted }
    log.onClear = r2
    log.repeat = r3
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log6.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
