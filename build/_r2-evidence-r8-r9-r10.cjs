// R8 切片下层可见时序 + R9 刮奶油视角闪动 + R10 盖层小料穿模 画面取证
// R8：下层截面只在移片（2400ms）后才暴露，切完（2050ms）只有切痕。
// R9：刮奶油结束时工具渐变归位，相机位置与朝向前后完全一致。
// R10：盖层压平 14mm 时同步上抬小料组，露出高度比例 ≥80%。
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r2-20261207/evidence/r8-r9-r10')
const log = []

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)

    // 固定机位：对准蛋糕
    const fixCam = async (dy) => {
      await m.evaluate((dy) => {
        const p = getCurrentPages().pop()
        const V = p.camera.position.constructor
        const wp = p.cake.getWorldPosition(new V())
        p.cameraPhase = p.data.phase
        p.cameraMove = null
        p.frameWork(false)
        p.camera.position.set(wp.x, wp.y + 0.30 + (dy || 0), wp.z + 0.62)
        p.camera.lookAt(new V(wp.x, wp.y + 0.03, wp.z))
        p.yaw = p.camera.rotation.y
        p.pitch = p.camera.rotation.x
        p.camera.updateMatrixWorld(true)
      }, dy || 0)
      await wait(250)
    }

    // ---------- R8：切片时序 ----------
    // 先按当前订单生成 fillingOptions（placeFruit/抹面都依赖它）
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (typeof p.applyOrder === 'function') p.applyOrder()
      else if (typeof p.syncOrderOptions === 'function') p.syncOrderOptions()
    })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    // onSliceTap 的守卫要求 transitionTitle 为空，必须等阶段过渡播完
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
    // 先把组装贴图初始化好（initAssembly 是异步的，要取 canvas）
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
    // 等切痕动画真正启动
    for (let i = 0; i < 60; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
      if (ok) break
      await wait(150)
    }
    await fixCam(0)
    const t0 = await m.evaluate(() => { const p = getCurrentPages().pop(); return p.cutMotion ? p.cutMotion.start : null })
    console.log('R8 切痕动画已启动', t0)
    const marks = [1000, 1800, 2100, 2300, 2450, 2700, 3000, 3400]
    const r8 = []
    for (const ms of marks) {
      const remain = t0 + ms - Date.now()
      if (remain > 0) await wait(remain)
      const st = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const a = p.cutMotion
        return {
          ms: a ? Date.now() - a.start : null,
          revealed: a ? !!a.revealed : null,
          traceDone: a ? !!a.traceDone : null,
          spongeVisible: p.sponge.visible,
          sliceVisible: p.slices.map(s => s.visible),
          remainderVisible: p.remainder.visible
        }
      })
      await shotScene(m, path.join(out, `r8-cut-${String(ms).padStart(4, '0')}ms.png`))
      r8.push(Object.assign({ mark: ms }, st))
      console.log('R8', ms + 'ms', JSON.stringify(st))
    }
    log.push({ step: 'R8', r8 })

    // 等切完进入下一阶段
    await wait(1200)

    // ---------- R9：刮奶油视角闪动 ----------
    // 进入抹面阶段，涂一段奶油再刮掉，比对刮前刮后相机
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'fill1Pipe', sliceCount: 1, stages: p.buildStagesFor('fill1Pipe') }, '组装')
    })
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
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.beginPipeStage('fill1Pipe') })
    await wait(500)
    // 挤一段奶油，让 appliedCream 有值（onClearCream 的守卫要求）。
    // paintCream 需要 hit.uv，直接构造命中点与 uv。
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const target = p.currentTargets().find(x => x.kind === 'disc')
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2
        const r = 0.05
        const hit = {
          point: new V(Math.cos(a) * r, 0, Math.sin(a) * r).applyMatrix4(target.ridge.matrixWorld),
          uv: { x: 0.5 + Math.cos(a) * 0.2, y: 0.5 + Math.sin(a) * 0.2 },
          object: target.ridge
        }
        p.paintCream(hit, target, 'pipe')
      }
    })
    await wait(900)
    const creamState = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { appliedCream: p.data.appliedCream, phase: p.data.phase }
    })
    console.log('R9 奶油状态', JSON.stringify(creamState))
    await fixCam(0)
    const camBefore = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        pos: p.camera.position.toArray().map(v => +v.toFixed(5)),
        quat: p.camera.quaternion.toArray().map(v => +v.toFixed(5)),
        yaw: +p.yaw.toFixed(5), pitch: +p.pitch.toFixed(5),
        spatula: p.spatula.position.toArray().map(v => +v.toFixed(4)),
        bag: p.bag.position.toArray().map(v => +v.toFixed(4))
      }
    })
    await shotScene(m, path.join(out, 'r9-00-before-scrape.png'))
    // 触发刮奶油
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.onClearCream()
    })
    await wait(60)
    const hasRework = await m.evaluate(() => !!getCurrentPages().pop().rework)
    console.log('R9 刮奶油已触发', hasRework)
    // 刮除过程 + 归位过程连拍
    const r9 = []
    for (const t of [150, 400, 700, 900, 1100]) {
      await wait(t === 150 ? 150 : 220)
      const st = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          rework: !!p.rework,
          spatula: p.spatula.position.toArray().map(v => +v.toFixed(4)),
          bag: p.bag.position.toArray().map(v => +v.toFixed(4)),
          camPos: p.camera.position.toArray().map(v => +v.toFixed(5)),
          camQuat: p.camera.quaternion.toArray().map(v => +v.toFixed(5))
        }
      })
      await shotScene(m, path.join(out, `r9-scrape-${String(t).padStart(4, '0')}ms.png`))
      r9.push(Object.assign({ t }, st))
      console.log('R9', t + 'ms', JSON.stringify(st))
    }
    await wait(900)
    const camAfter = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        pos: p.camera.position.toArray().map(v => +v.toFixed(5)),
        quat: p.camera.quaternion.toArray().map(v => +v.toFixed(5)),
        yaw: +p.yaw.toFixed(5), pitch: +p.pitch.toFixed(5),
        spatula: p.spatula.position.toArray().map(v => +v.toFixed(4)),
        bag: p.bag.position.toArray().map(v => +v.toFixed(4))
      }
    })
    await shotScene(m, path.join(out, 'r9-99-after-scrape.png'))
    const posSame = camBefore.pos.every((v, i) => Math.abs(v - camAfter.pos[i]) < 1e-4)
    const quatSame = camBefore.quat.every((v, i) => Math.abs(v - camAfter.quat[i]) < 1e-4)
    console.log('R9 相机位置一致', posSame, '朝向一致', quatSame)
    console.log('R9 相机前', JSON.stringify(camBefore.pos), '后', JSON.stringify(camAfter.pos))
    log.push({ step: 'R9', camBefore, camAfter, posSame, quatSame, r9 })

    // ---------- R10：盖层小料穿模 ----------
    // 在第一层放水果，再盖第二层，量小料露出比例
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'fill1Fruit', sliceCount: 1, stages: p.buildStagesFor('fill1Fruit') }, '组装')
    })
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
    await fixCam(0)
    // 放 6 个水果（placeFruit 的 hit.point 必须是世界坐标）
    const prep = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      // placeFruit 的守卫要求 fruitType 在 fillingOptions 里且 owned !== false
      const ok = (p.data.fillingOptions || []).find(o => o.owned !== false)
      if (ok) p.setData({ fruitType: ok.key })
      return { fruitType: p.data.fruitType, options: (p.data.fillingOptions || []).map(o => o.key + ':' + o.owned) }
    })
    console.log('R10 前置', JSON.stringify(prep))
    const placed = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const target = p.currentTargets().find(t => t.kind === 'disc')
      if (!target) return { err: '找不到 target' }
      target.ridge.updateMatrixWorld(true)
      const out = []
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * Math.PI * 2
        // 世界坐标落在胚面上
        const wp = new V(Math.cos(ang) * 0.05, 0, Math.sin(ang) * 0.05).applyMatrix4(target.ridge.matrixWorld)
        p.placeFruit({ point: wp, object: target.ridge }, target)
        out.push(i)
      }
      return { placed: out.length, fruitCount: p.data.fruitCount, groupCount: p.fillings[0].fruits.children.length }
    })
    console.log('R10 放水果', JSON.stringify(placed))
    await wait(1200)
    await fixCam(0)
    await shotScene(m, path.join(out, 'r10-00-before-layer.png'))
    const before = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const group = p.fillings[0].fruits
      const items = []
      group.children.forEach(f => {
        f.updateMatrixWorld(true)
        const box = new (p.scene.constructor === Object ? Object : Object)()
        items.push({ y: +f.position.y.toFixed(4), scaleY: +f.scale.y.toFixed(3) })
      })
      return { groupY: +group.position.y.toFixed(4), count: group.children.length, items }
    })
    console.log('R10 盖层前', JSON.stringify(before))
    // 盖第二层
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onNextLayer() })
    await wait(1800)
    await fixCam(0)
    await shotScene(m, path.join(out, 'r10-99-after-layer.png'))
    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const group = p.fillings[0].fruits
      const items = []
      group.children.forEach(f => items.push({ y: +f.position.y.toFixed(4) }))
      // 第二层底面世界高度
      const V = p.camera.position.constructor
      const slice = p.slices[1]
      slice.updateMatrixWorld(true)
      const pos = slice.geometry.attributes.position
      let minLocalY = Infinity
      for (let i = 0; i < pos.count; i++) if (pos.getY(i) < minLocalY) minLocalY = pos.getY(i)
      const v = new V(0, minLocalY, 0).applyMatrix4(slice.matrixWorld)
      // 小料顶面与底面世界高度
      // 小料可能是 Group（多部件），要遍历其下所有 mesh 取整体包围盒
      let fruitBottom = Infinity, fruitTop = -Infinity
      group.children.forEach(f => {
        f.updateMatrixWorld(true)
        f.traverse(o => {
          if (!o.isMesh || !o.geometry) return
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
          const bb = o.geometry.boundingBox
          for (const yy of [bb.min.y, bb.max.y]) {
            const w = new V(0, yy, 0).applyMatrix4(o.matrixWorld)
            if (w.y < fruitBottom) fruitBottom = w.y
            if (w.y > fruitTop) fruitTop = w.y
          }
        })
      })
      return {
        groupY: +group.position.y.toFixed(4),
        sliceBottomWorldY: +v.y.toFixed(4),
        fruitBottomWorldY: +fruitBottom.toFixed(4),
        fruitTopWorldY: +fruitTop.toFixed(4),
        fruitHeight: +(fruitTop - fruitBottom).toFixed(4),
        visibleHeight: +(fruitTop - Math.max(fruitBottom, v.y)).toFixed(4)
      }
    })
    console.log('R10 盖层后', JSON.stringify(after))
    const ratio = after.fruitHeight > 0 ? after.visibleHeight / after.fruitHeight : 0
    console.log('R10 露出比例', (ratio * 100).toFixed(1) + '%', ratio >= 0.8 ? '✓ 达标' : '✗ 不足')
    log.push({ step: 'R10', before, after, ratio })

    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
