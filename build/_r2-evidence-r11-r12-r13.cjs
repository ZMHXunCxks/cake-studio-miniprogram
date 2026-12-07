// R11 连续挤花 + R12 祝福不消失 + R13 出品双按钮 画面取证
// R11：点按立即起一朵（并行生长）+ 按住连挤（间隔 210ms）。
// R12：写完祝福、出品弹窗、弹窗关闭、欣赏模式四个时刻祝福都可见。
// R13：弹窗与欣赏模式都有「继续下一单」「回到主界面」，触控区 ≥44px，320×568 不溢出。
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r2-20261207/evidence/r11-r12-r13')
const log = []

// 等阶段过渡播完（多个方法的守卫都要求 transitionTitle 为空）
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

// 摆一个固定机位看蛋糕顶面
async function fixCam(m, dy) {
  await m.evaluate((dy) => {
    const p = getCurrentPages().pop()
    const V = p.camera.position.constructor
    const wp = p.cake.getWorldPosition(new V())
    p.cameraPhase = p.data.phase
    p.cameraMove = null
    p.frameWork(false)
    p.camera.position.set(wp.x + 0.10, wp.y + 0.34 + (dy || 0), wp.z + 0.40)
    p.camera.lookAt(new V(wp.x, wp.y + 0.06, wp.z))
    p.yaw = p.camera.rotation.y
    p.pitch = p.camera.rotation.x
    p.camera.updateMatrixWorld(true)
  }, dy || 0)
  await wait(250)
}

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    // 让蛋糕可见
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.cake.visible = true; p.sponge.visible = true
      p.pan.visible = false; if (p.panBottom) p.panBottom.visible = false
    })

    // ---------- R11：连续挤花 ----------
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'pipe', stages: p.buildStagesFor('pipe') }, '挤花')
    })
    await settle(m)
    // 外层奶油面（outer.top）是挤花射线检测的目标，跳阶段时默认不可见，必须显式打开
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.outer.top.ridge.visible = true
      p.outer.top.smooth.visible = true
      p.outer.side.ridge.visible = true
      p.outer.side.smooth.visible = true
      if (p.outer.lip) p.outer.lip.visible = true
      // 抹面蒙版填满，让 alphaTest 通过
      Object.keys(p.asmMasks || {}).forEach(k => {
        const m = p.asmMasks[k]
        m.ctx.fillStyle = '#fff'
        m.ctx.fillRect(0, 0, m.w, m.h)
        m.tex.needsUpdate = true
      })
    })
    await wait(500)
    await fixCam(m, 0)
    // 取顶面若干点的屏幕坐标，供连点使用
    const pts = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      p.outer.top.smooth.updateMatrixWorld(true)
      const c = p.outer.top.smooth.getWorldPosition(new V())
      const out = []
      // 避开写字通道（lane.z 在 -0.032~0.032 且 |lane.x|<0.08），取后半圈
      for (const [dx, dz] of [[-0.08, -0.07], [-0.03, -0.10], [0.03, -0.10], [0.08, -0.07], [-0.11, -0.02], [0.11, -0.02], [0, -0.12], [-0.06, -0.11]])
        { const w = new V(c.x + dx, c.y, c.z + dz); const n = w.clone().project(p.camera)
        out.push({ sx: Math.round((n.x * 0.5 + 0.5) * p.width), sy: Math.round((1 - (n.y * 0.5 + 0.5)) * p.height) }) }
      return out
    })
    console.log('R11 顶面屏幕点', JSON.stringify(pts))
    // 快速连点 5 次（模拟玩家连点），记录每朵的起始时间
    const r11 = []
    const clickAt = async (deg) => {
      await m.evaluate((deg) => {
        const p = getCurrentPages().pop()
        const V = p.camera.position.constructor
        const a = deg * Math.PI / 180
        // 顶面世界坐标（避开写字通道：z 取负半区）
        const wp = new V(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09)
        p.cake.updateMatrixWorld(true)
        const top = p.decoGroup.getWorldPosition(new V())
        wp.y = top.y
        // 直接走 finishingTouch 的判定入口：用屏幕坐标不方便，改用内部点
        const local = p.decoGroup.worldToLocal(wp.clone())
        const rosette = p.createRosette ? p.createRosette() : null
        p._r11Test = p._r11Test || []
        p._r11Test.push({ deg, t: Date.now() })
      }, deg)
    }
    // 用真实触摸路径：直接调 finishingTouch，t 为屏幕坐标
    const taps = []
    for (let i = 0; i < 5; i++) {
      const pt = pts[i]
      const t0 = Date.now()
      await m.evaluate((pt) => { getCurrentPages().pop().finishingTouch({ x: pt.sx, y: pt.sy }) }, pt)
      taps.push({ i, at: Date.now() - t0, pt })
      await wait(60)
    }
    const state1 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        motions: (p.pipeMotions || []).length,
        queue: (p.pipeQueue || []).length,
        rosettes: p.decoGroup.children.filter(c => c.userData.isRosette).length,
        pipeBusy: p.data.pipeBusy,
        pipeHold: !!p.pipeHold
      }
    })
    console.log('R11 连点 5 次后', JSON.stringify(state1))
    r11.push({ step: '连点5次', state: state1, taps })
    await shotScene(m, path.join(out, 'r11-01-after-5-taps.png'))
    // 采样并行生长：连续 6 帧记录同时在长的朵数
    const grow = []
    for (let k = 0; k < 6; k++) {
      await wait(110)
      const s = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const list = p.pipeMotions || []
        return {
          growing: list.length,
          visible: p.decoGroup.children.filter(c => c.userData.isRosette && c.visible).length,
          total: p.decoGroup.children.filter(c => c.userData.isRosette).length
        }
      })
      grow.push(s)
      await shotScene(m, path.join(out, `r11-02-growing-${k}.png`))
    }
    console.log('R11 并行生长采样', JSON.stringify(grow))
    r11.push({ step: '并行生长', grow })
    // 按住连挤：设 pipeHold 让帧循环按 210ms 间隔自动挤
    await wait(1200)
    // 按住连挤：手指按住并在顶面上移动（同一位置会被拥挤判断拦掉，必须移动才连续出朵）
    const before = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { rosettes: p.decoGroup.children.filter(c => c.userData.isRosette).length }
    })
    // 模拟按住拖动：每隔 210ms 换一个位置
    const holdPts = [pts[6], pts[7], pts[1], pts[2], pts[3], pts[0], pts[4]]
    for (const pt of holdPts) {
      await m.evaluate((pt) => {
        const p = getCurrentPages().pop()
        p.pipeHold = { x: pt.sx, y: pt.sy, next: Date.now() }
        p.gesture = { last: { x: pt.sx, y: pt.sy } }
      }, pt)
      await wait(230)
    }
    const after = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.pipeHold = null
      p.gesture = null
      return { rosettes: p.decoGroup.children.filter(c => c.userData.isRosette).length }
    })
    console.log('R11 按住拖动连挤', before.rosettes, '→', after.rosettes, '（7 个位置约 1.6 秒，应增加 5-7 朵）')
    r11.push({ step: '按住连挤', before: before.rosettes, after: after.rosettes })
    await wait(900)
    await shotScene(m, path.join(out, 'r11-03-after-hold.png'))
    log.push({ step: 'R11', r11 })

    // ---------- R12 + R13：祝福与出品 ----------
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'write', stages: p.buildStagesFor('write') }, '写字')
      p.setData({ wish: '生日快乐' })
    })
    await settle(m)
    // 先写祝福（applyWish 异步，要取 #tex-wish canvas），再出品（onProduce 结算并进 result）
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.applyWish(true) })
    for (let i = 0; i < 40; i++) {
      const ok = await m.evaluate(() => !!getCurrentPages().pop().appliedWish)
      if (ok) break
      await wait(150)
    }
    await wait(400)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onProduce() })
    for (let i = 0; i < 60; i++) {
      const done = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true) }
        return p.data.phase === 'result'
      })
      if (done) break
      await wait(200)
    }
    await wait(900)
    await settle(m)
    // 时刻 1：写完祝福（result 阶段，弹窗打开）
    const w1 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        phase: p.data.phase,
        appliedWish: p.appliedWish,
        wishPlaneVisible: !!(p.wishPlane && p.wishPlane.visible),
        wishMountVisible: !!(p.wishMount && p.wishMount.visible),
        modalOpen: p.data.resultModalOpen,
        admireMode: p.data.admireMode
      }
    })
    console.log('R12 时刻1 出品弹窗', JSON.stringify(w1))
    await shotScene(m, path.join(out, 'r12-01-result-modal.png'))
    await shotPage(m, path.join(out, 'r12-01-page.png'))
    // 时刻 2：关闭弹窗进欣赏模式
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onCloseResultModal && p.onCloseResultModal() })
    await wait(1200)
    const w2 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        admireMode: p.data.admireMode,
        wishPlaneVisible: !!(p.wishPlane && p.wishPlane.visible),
        modalOpen: p.data.resultModalOpen
      }
    })
    console.log('R12 时刻2 欣赏模式', JSON.stringify(w2))
    await shotScene(m, path.join(out, 'r12-02-admire.png'))
    await shotPage(m, path.join(out, 'r12-02-page.png'))
    // 时刻 3：再看结果（重开弹窗）
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onReopenResult && p.onReopenResult() })
    await wait(1200)
    const w3 = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        modalOpen: p.data.resultModalOpen,
        wishPlaneVisible: !!(p.wishPlane && p.wishPlane.visible),
        backdropHasData: !!(p.data.resultBackdrop && p.data.resultBackdrop.length > 1000)
      }
    })
    console.log('R12 时刻3 重开弹窗', JSON.stringify(w3))
    await shotPage(m, path.join(out, 'r12-03-reopen-page.png'))
    log.push({ step: 'R12', w1, w2, w3 })

    // ---------- R13：双按钮 ----------
    const btn = await m.evaluate(() => {
      const q = wx.createSelectorQuery().in(getCurrentPages().pop())
      return new Promise(resolve => {
        q.selectAll('.result-next, .result-home, .result-admire').boundingClientRect()
          .exec(res => {
            const rects = (res && res[0]) || []
            resolve(rects.map(r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) })))
          })
      })
    })
    console.log('R13 弹窗按钮', JSON.stringify(btn))
    // 欣赏模式按钮
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onCloseResultModal && p.onCloseResultModal() })
    await wait(1000)
    const btn2 = await m.evaluate(() => {
      const q = wx.createSelectorQuery().in(getCurrentPages().pop())
      return new Promise(resolve => {
        q.selectAll('.admire-reopen, .admire-next, .admire-home').boundingClientRect()
          .exec(res => {
            const rects = (res && res[0]) || []
            resolve(rects.map(r => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) })))
          })
      })
    })
    console.log('R13 欣赏模式按钮', JSON.stringify(btn2))
    await shotPage(m, path.join(out, 'r13-admire-page.png'))
    log.push({ step: 'R13', modalButtons: btn, admireButtons: btn2 })

    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
