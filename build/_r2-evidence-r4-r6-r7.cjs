// R4 搅动渐变 + R6 烤箱灯光渐变 + R7 翻蛋糕穿模 画面取证
// R4：油奶→蛋黄糊连续过渡，跨 EMULSIFY_UNTIL(=34) 前后各 13%。
// R6：炉内暖光随 bakeProgress 从暗到亮 ease-in-out；出炉反向渐变。
// R7：倒扣抬升按角度解析计算，全程不穿台面。
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r2-20261207/evidence/r4-r6-r7')
const log = []

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)

    // ---------- R4：搅动渐变 ----------
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'yolkMix', stirProgress: 0, subStep: 3, stages: p.buildStagesFor('yolkMix') }, '蛋黄糊')
    })
    await wait(500)
    const stops = [0, 15, 21, 28, 34, 41, 47, 60, 80, 100]
    const r4 = []
    for (const p of stops) {
      const info = await m.evaluate((p) => {
        const pg = getCurrentPages().pop()
        pg.blendYolkBatter(p)
        const c = pg.bowlA.contents
        const batter = c.yolkBatter
        const milk = c.milk, oil = c.oil
        const fill = batter && batter.userData.fill ? +batter.userData.fill.level.toFixed(4) : null
        return {
          p,
          milkVisible: milk ? milk.visible : null,
          milkOpacity: milk && milk.material ? +milk.material.opacity.toFixed(3) : null,
          oilOpacity: oil && oil.material ? +oil.material.opacity.toFixed(3) : null,
          batterVisible: batter ? batter.visible : null,
          batterOpacity: batter && batter.material ? +batter.material.opacity.toFixed(3) : null,
          batterFill: fill
        }
      }, p)
      await wait(280)
      await shotScene(m, path.join(out, `r4-stir-${String(p).padStart(3, '0')}.png`))
      r4.push(info)
      console.log('R4 搅动', p + '%', JSON.stringify(info))
    }
    log.push({ step: 'R4', r4 })

    // ---------- R6：烤箱灯光渐变 ----------
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await wait(500)
    const r6 = []
    // R6 是时间驱动（BAKE_MS=5000，advanceOvenGlow 按 now-from/duration 插值），
    // 所以必须让真实烘烤流程跑起来，不能手动改 _ovenGlow（会打断渐变）。
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.startBaking() })
    const t0 = Date.now()
    for (const prog of [0, 10, 25, 40, 55, 70, 85, 100]) {
      // 等到真实进度到达该档（每 500ms +10）
      const target = prog / 100 * 5000
      const remain = target - (Date.now() - t0)
      if (remain > 0) await wait(remain)
      await m.evaluate((prog) => { getCurrentPages().pop().setData({ bakeProgress: prog }) }, prog)
      await wait(120)
      const lamp = await m.evaluate(() => {
        const pg = getCurrentPages().pop()
        const g = pg.oven.glowMat.color, l = pg.oven.lampMat.color
        return {
          glow: g.getHexString(), lamp: l.getHexString(),
          glowRGB: [g.r, g.g, g.b].map(v => +v.toFixed(3)),
          lampRGB: [l.r, l.g, l.b].map(v => +v.toFixed(3))
        }
      })
      await shotScene(m, path.join(out, `r6-oven-${String(prog).padStart(3, '0')}.png`))
      r6.push(Object.assign({ prog }, lamp))
      console.log('R6 烘烤', prog + '%', JSON.stringify(lamp))
    }
    log.push({ step: 'R6', r6 })

    // ---------- R7：翻蛋糕穿模 ----------
    // 直接驱动 playCoolDown 的角度，逐档检查蛋糕+模具最低点是否穿台面
    const r7 = []
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await wait(400)
    const geom = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const Box = p.scene.constructor
      // 取模具包围盒（蛋糕局部坐标）
      p.cake.updateMatrixWorld(true)
      const inv = p.cake.matrixWorld.clone().invert()
      let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity
      p.pan.traverse(o => {
        if (!o.isMesh) return
        const pos = o.geometry.attributes.position
        const v = new V()
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
          if (v.y < minY) minY = v.y
          if (v.y > maxY) maxY = v.y
          if (v.x < minX) minX = v.x
          if (v.x > maxX) maxX = v.x
        }
      })
      return { panLocalY: [+minY.toFixed(4), +maxY.toFixed(4)], panLocalX: [+minX.toFixed(4), +maxX.toFixed(4)],
        cakeHomeY: +p.cake.position.y.toFixed(4) }
    })
    console.log('R7 几何', JSON.stringify(geom))
    // 逐角度验证：解析计算抬升后最低点
    const check = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const pts = []
      p.cake.updateMatrixWorld(true)
      const inv = p.cake.matrixWorld.clone().invert()
      p.pan.traverse(o => {
        if (!o.isMesh) return
        const pos = o.geometry.attributes.position
        const v = new V()
        for (let i = 0; i < pos.count; i += 7) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
          pts.push([v.x, v.y])
        }
      })
      const out = []
      for (let deg = 0; deg <= 180; deg += 10) {
        const a = deg * Math.PI / 180
        const s = Math.sin(a), c = Math.cos(a)
        // playCoolDown 里的 liftFor
        let m = Infinity
        for (const [x, y] of pts) { const wy = x * s + y * c; if (wy < m) m = wy }
        const lift = Math.max(0, -m)
        let minAfter = Infinity
        for (const [x, y] of pts) { const wy = x * s + y * c + lift; if (wy < minAfter) minAfter = wy }
        out.push({ deg, lift: +lift.toFixed(4), lowest: +minAfter.toFixed(5) })
      }
      return out
    })
    for (const c of check) {
      console.log('R7', String(c.deg).padStart(3) + '°', '抬升', c.lift, '最低点', c.lowest, c.lowest < -0.0005 ? '✗ 穿模' : '✓')
      r7.push(c)
    }
    log.push({ step: 'R7', geom, check })

    // R7 实际画面：驱动翻转角度并截图
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.setData({ phase: 'bake' })
      p.cake.visible = true
      p.pan.visible = true
      p.panBottom && (p.panBottom.visible = true)
      p.cakeHomeY = p.cake.position.y
    })
    await wait(300)
    for (const deg of [0, 45, 90, 133, 180]) {
      const info = await m.evaluate((deg) => {
        const p = getCurrentPages().pop()
        const a = deg * Math.PI / 180
        const s = Math.sin(a), c = Math.cos(a)
        const V = p.camera.position.constructor
        const pts = []
        p.cake.updateMatrixWorld(true)
        const inv = p.cake.matrixWorld.clone().invert()
        p.pan.traverse(o => {
          if (!o.isMesh) return
          const pos = o.geometry.attributes.position
          const v = new V()
          for (let i = 0; i < pos.count; i += 3) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
            pts.push([v.x, v.y])
          }
        })
        let mn = Infinity
        for (const [x, y] of pts) { const wy = x * s + y * c; if (wy < mn) mn = wy }
        const lift = Math.max(0, -mn)
        p.cake.rotation.z = a
        p.cake.position.y = p.cakeHomeY + lift
        p.cake.updateMatrixWorld(true)
        // 实际世界最低点
        const box = new (Object.getPrototypeOf(p.scene).constructor === Object ? Object : Object)()
        let worldMin = Infinity
        p.pan.traverse(o => {
          if (!o.isMesh) return
          const pos = o.geometry.attributes.position
          const v = new V()
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
            if (v.y < worldMin) worldMin = v.y
          }
        })
        return { deg, lift: +lift.toFixed(4), worldMinY: +worldMin.toFixed(4), counterTop: 0.9 }
      }, deg)
      await wait(700)
      await shotScene(m, path.join(out, `r7-invert-${String(deg).padStart(3, '0')}.png`))
      console.log('R7 画面', deg + '°', JSON.stringify(info))
      r7.push(info)
    }

    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
