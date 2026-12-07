// R1 称重读数 + R3 拿鸡蛋动作 画面取证
// R1：读数区显示「当前/目标 g」，随加入量变化，达标/超差变色；鸡蛋按 50g/枚折算。
// R3：备料阶段加鸡蛋，鸡蛋从蛋托飞到碗边（620ms 抛物线）；磕蛋在分蛋阶段，读数递减。
const path = require('path')
const { connect, enterKitchen, shotScene, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r2-20261207/evidence/r1-r3')
const log = []

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(700)

    // ---------- R1：面粉称重读数 ----------
    // 面粉目标 120g、容差 10g。倒到 0 / 60 / 120 / 135（超差）四个点各截一张整页。
    const flourStops = [0, 60, 120, 135]
    for (const g of flourStops) {
      const info = await m.evaluate((g) => {
        const p = getCurrentPages().pop()
        const item = p.currentItem()
        item.poured = g
        p.syncWeighPanel(item)
        return { name: item.name, target: item.target, tol: item.tol, unit: item.unit, poured: item.poured }
      }, g)
      await wait(350)
      await shotPage(m, path.join(out, `r1-flour-${String(g).padStart(3, '0')}g.png`))
      const ui = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          scaleWeight: p.data.scaleWeight,
          scaleTarget: p.data.scaleTarget,
          scaleUnit: p.data.scaleUnit,
          scaleState: p.data.scaleState,
          feedbackText: p.data.feedbackText,
          feedbackCls: p.data.feedbackCls
        }
      })
      log.push({ step: 'R1 面粉', poured: g, item: info, ui })
      console.log('R1 面粉', g + 'g', JSON.stringify(ui))
    }

    // ---------- R1：鸡蛋按 50g/枚折算 ----------
    // 走到鸡蛋那一项，逐枚加入，看读数是否按 50g 递增。
    const eggUi = []
    for (let n = 1; n <= 4; n++) {
      const ui = await m.evaluate((n) => {
        const p = getCurrentPages().pop()
        // 跳到鸡蛋项
        const items = p.data.recipe || []
        const idx = items.findIndex(i => i.unit === '枚')
        if (idx < 0) return { err: '找不到鸡蛋项' }
        for (let i = 0; i < idx; i++) { items[i].poured = items[i].target; items[i].confirmed = true }
        const item = items[idx]
        item.poured = n
        p.setData({ currentKey: item.key })
        p.syncWeighPanel(item)
        return {
          name: item.name, target: item.target, unit: item.unit, poured: item.poured,
          scaleWeight: p.data.scaleWeight, scaleTarget: p.data.scaleTarget,
          scaleUnit: p.data.scaleUnit, scaleState: p.data.scaleState
        }
      }, n)
      await wait(300)
      await shotPage(m, path.join(out, `r1-egg-${n}.png`))
      eggUi.push(ui)
      console.log('R1 鸡蛋', n + '枚', JSON.stringify(ui))
    }
    log.push({ step: 'R1 鸡蛋读数', eggUi })

    // ---------- R3：拿鸡蛋动作（飞行序列） ----------
    // 重置到鸡蛋项为 0，然后点「加一枚」，在飞行途中连拍。
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const items = p.data.recipe || []
      const idx = items.findIndex(i => i.unit === '枚')
      const item = items[idx]
      item.poured = 0
      item.confirmed = false
      p.setData({ currentKey: item.key })
      p.syncWeighPanel(item)
      p.eggFlights = []
      // 全部鸡蛋先归位蛋托
      const tray = p.ingredients.items.eggs
      p.ingredients.eggMeshes.forEach(e => { if (e.parent !== tray) tray.add(e) })
    })
    await wait(500)
    await shotScene(m, path.join(out, 'r3-00-before.png'))
    // 记录蛋托与碗的位置，验证飞行终点在碗边
    const geom = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const tray = p.ingredients.items.eggs
      const egg0 = p.ingredients.eggMeshes[0]
      egg0.updateMatrixWorld(true)
      const from = egg0.getWorldPosition(new V())
      const bowl = p.bowlA.group.position
      return { from: from.toArray(), bowl: bowl.toArray() }
    })
    console.log('R3 几何', JSON.stringify(geom))

    // 触发加蛋并连拍飞行过程
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onAddEgg() })
    for (const t of [120, 320, 520, 800]) {
      await wait(t === 120 ? 120 : 200)
      await shotScene(m, path.join(out, `r3-fly-${String(t).padStart(3, '0')}ms.png`))
    }
    // 落定后
    await wait(600)
    await shotScene(m, path.join(out, 'r3-99-landed.png'))
    const landed = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const egg = p.ingredients.eggMeshes[0]
      egg.updateMatrixWorld(true)
      const pos = egg.getWorldPosition(new V())
      const bowl = p.bowlA.group.position
      const dx = pos.x - bowl.x, dz = pos.z - bowl.z, dy = pos.y - bowl.y
      return {
        eggPos: pos.toArray().map(v => +v.toFixed(4)),
        bowlPos: bowl.toArray().map(v => +v.toFixed(4)),
        offset: [+dx.toFixed(4), +dy.toFixed(4), +dz.toFixed(4)],
        horizontalDist: +Math.hypot(dx, dz).toFixed(4),
        flightsLeft: (p.eggFlights || []).length
      }
    })
    console.log('R3 落定', JSON.stringify(landed))
    log.push({ step: 'R3 拿蛋', geom, landed })

    // ---------- R3：磕蛋时读数递减 ----------
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const items = p.data.recipe || []
      const idx = items.findIndex(i => i.unit === '枚')
      const item = items[idx]
      item.poured = 4
      item.confirmed = true
      p.setData({ currentKey: item.key })
      p.advancePhase({ phase: 'separate', eggsLeft: 4, stages: p.buildStagesFor ? p.buildStagesFor('separate') : undefined }, '分蛋')
    })
    await wait(600)
    const crack = []
    for (let n = 1; n <= 4; n++) {
      await m.evaluate(() => { getCurrentPages().pop().onSeparateTap() })
      await wait(500)
      const ui = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return { eggsLeft: p.data.eggsLeft, scaleWeight: p.data.scaleWeight, phase: p.data.phase }
      })
      await shotPage(m, path.join(out, `r3-crack-${n}.png`))
      crack.push(ui)
      console.log('R3 磕蛋', n, JSON.stringify(ui))
    }
    log.push({ step: 'R3 磕蛋读数', crack })

    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
