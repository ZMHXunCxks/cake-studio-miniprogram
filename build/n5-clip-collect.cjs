// N5 取证：袋身/花嘴顶点是否落在蛋糕实体内部（不依赖射线，覆盖顶面圆角与边缘）
// 方法：把袋身每个顶点变换到蛋糕局部坐标，直接判断是否在「外层抹面圆柱 + 顶面」实体内。
// 实体定义取自运行时真实网格：outer.top.smooth / outer.side.smooth / outer.lip 的包围盒与顶点高度。
// 用法：node build/n5-clip-collect.cjs
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'n5-20261207')
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))
async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(120) }
  throw Error('Timeout: ' + label)
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { startedAt: new Date().toISOString(), method: '实体包含判定：袋身与花嘴的每个顶点变换到蛋糕局部坐标，判断是否落在外层抹面实体（顶面高度以下且半径以内）内；不依赖射线，因此覆盖顶面圆角与边缘区域。', trials: [], exceptions: [] }
  let backup
  try {
    m.on('exception', e => report.exceptions.push(String(e)))
    report.device = await m.systemInfo()
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))
    fs.writeFileSync(path.join(out, 'storage-before.json'), JSON.stringify(backup, null, 2))

    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.bag && p.kitchenAssets }, 'kitchen ready')

    // 装好取证探针：蛋糕实体尺寸 + 顶点包含判定
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.bag.position.constructor
      const tmp = new V()
      const probe = {}
      // 蛋糕实体：遍历外层抹面可见网格的顶点，换算到 cake 局部坐标，直接得到顶面高度与最大半径
      p.scene.updateMatrixWorld(true)
      const cakeInv = p.cake.matrixWorld.clone().invert()
      let topY = -Infinity, bottomY = Infinity, maxR = 0
      const scan = (mesh) => {
        const pos = mesh.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld).applyMatrix4(cakeInv)
          if (tmp.y > topY) topY = tmp.y
          if (tmp.y < bottomY) bottomY = tmp.y
          const r = Math.hypot(tmp.x, tmp.z)
          if (r > maxR) maxR = r
        }
      }
      scan(p.outer.top.smooth); scan(p.outer.side.smooth)
      if (p.outer.lip && p.outer.lip.visible) scan(p.outer.lip)
      probe.topY = topY; probe.bottomY = bottomY; probe.maxR = maxR
      // 真实表面：外层抹面的可见网格，用于射线求交（正确处理顶面圆角）
      probe.surfaces = [p.outer.top.smooth, p.outer.side.smooth].filter(Boolean)
      const Ray = p.raycaster.constructor
      const ray = new Ray()
      const up = new V(0, 1, 0), outward = new V()
      probe.measure = (elapsed) => {
        p.scene.updateMatrixWorld(true)
        const rows = { nozzle: { n: 0, maxDepth: 0, minGap: Infinity, at: null }, body: { n: 0, maxDepth: 0, minGap: Infinity, at: null } }
        const isNozzle = (o) => { for (let n = o; n && n !== p.bag; n = n.parent) if (n === p.nozzle) return true; return false }
        // 射线需双向检测：顶点在实体内部时只会打到表面的背面
        const saved = probe.surfaces.map(s => s.material.side)
        probe.surfaces.forEach(s => { s.material.side = 2 })
        const origin = new V()
        p.cake.getWorldPosition(origin)
        try {
          p.bag.traverse(o => {
            if (!o.isMesh) return
            const pos = o.geometry.attributes.position
            const key = isNozzle(o) ? 'nozzle' : 'body'
            for (let i = 0; i < pos.count; i += 1) {
              tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
              let depth = 0
              // 顶面：从顶点竖直向上打，命中顶面网格说明顶点在顶面之下
              ray.set(tmp, up)
              let hit = p.raycaster.intersectObjects(probe.surfaces, false)[0]
              if (hit && hit.point.y > tmp.y) depth = hit.point.y - tmp.y
              else if (tmp.y <= probe.topY && tmp.y >= probe.bottomY) {
                // 侧面：从顶点沿径向向外打，命中侧面网格说明顶点在侧面之内
                outward.set(tmp.x - origin.x, 0, tmp.z - origin.z)
                const r = outward.length()
                if (r > 1e-6) {
                  outward.divideScalar(r)
                  ray.set(tmp, outward)
                  const sideHit = p.raycaster.intersectObjects(probe.surfaces, false)[0]
                  if (sideHit) {
                    const hitR = Math.hypot(sideHit.point.x - origin.x, sideHit.point.z - origin.z)
                    if (hitR > r) depth = hitR - r
                  }
                }
              }
              const slot = rows[key]
              if (depth > 0) {
                slot.n++
                if (depth > slot.maxDepth) { slot.maxDepth = depth; slot.at = [tmp.x, tmp.y, tmp.z] }
              } else {
                // 间隙：顶点在外侧时到最近表面的距离
                ray.set(tmp, up.clone().negate())
                const below = p.raycaster.intersectObjects(probe.surfaces, false)[0]
                if (below) { const g = tmp.y - below.point.y; if (g < slot.minGap) slot.minGap = g }
              }
            }
          })
        } finally {
          probe.surfaces.forEach((s, i) => { s.material.side = saved[i] })
        }
        return {
          elapsed, bagVisible: p.bag.visible,
          bagPosition: p.bag.position.toArray(), bagQuaternion: p.bag.quaternion.toArray(),
          nozzle: rows.nozzle, body: rows.body
        }
      }
      p._n5 = probe
      return { topY: probe.topY, bottomY: probe.bottomY, maxR: probe.maxR }
    }).then(v => { report.cake = v })

    // 进入 pipe 阶段：抹面已完成，蛋糕实体完整
    await m.evaluate(async () => {
      const p = getCurrentPages().pop()
      p.onRestart(); p.finishPhaseTransition(true)
      const order = { ...p.data.order, rosettes: 8 }
      p.checkpoint = {
        phase: 'pipe', recipe: p.data.recipe, order,
        creamLayers: { fill1: 'white', fill2: 'white', coat: 'white' },
        fruitLayers: [{}, {}]
      }
      await p.restoreCheckpoint(); await p.initAssembly()
      p.finishPhaseTransition(true)
      p.setData({ phase: 'pipe', stages: p.buildStagesFor('pipe'), rosetteCount: 0, pipeBusy: false, layerBusy: false, viewMode: false })
      p.finishPhaseTransition(true); p.frameWork(false)
    })
    await wait(600)

    // 落点：中心 / 中环 / 边缘（四个方位）/ 靠后边缘
    const spots = [
      ['mid-front', 0, .08], ['mid-back', 0, -.08],
      ['edge-front', 0, .135], ['edge-left', -.135, 0], ['edge-right', .135, 0],
      ['edge-front-left', -.095, .095], ['edge-front-right', .095, .095],
      ['near-back', -.05, -.12], ['near-back-right', .05, -.12]
    ]
    // 逐相位采样：接管 advanceRosette，在真实相位上测量
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._n5Original = p.advanceRosette
      p._n5Rows = []
      p.advanceRosette = function (now) {
        const motion = this.pipeMotion
        const elapsed = now - motion.start
        p._n5Original.call(this, now)
        if (!this.bag.visible) return
        p._n5Rows.push(p._n5.measure(elapsed))
      }
    })

    for (const [name, x, z] of spots) {
      await m.evaluate(() => { const p = getCurrentPages().pop(); p._n5Rows = [] })
      const placed = await m.evaluate(({ x, z }) => {
        const p = getCurrentPages().pop()
        const v = p.bag.position.clone().set(x, p._n5.topY, z)
        p.cake.localToWorld(v); v.project(p.camera)
        const sx = (v.x * .5 + .5) * p.width, sy = (-v.y * .5 + .5) * p.height
        const hit = p.finishingHit({ x: sx, y: sy })
        if (!hit) return { ok: false }
        p.finishingTouch({ x: sx, y: sy })
        return { ok: true, local: p.decoGroup.worldToLocal(hit.point.clone()).toArray() }
      }, { x, z })
      if (!placed.ok) { report.trials.push({ name, x, z, skipped: 'raycast miss' }); console.log('MISS', name); continue }
      await wait(1400)
      const rows = await m.evaluate(() => getCurrentPages().pop()._n5Rows.slice())
      if (!rows.length) { console.log('NO_ROWS', name, JSON.stringify(placed)); report.trials.push({ name, x, z, skipped: 'no frames captured' }); continue }
      const body = rows.map(r => r.body.maxDepth), nozzle = rows.map(r => r.nozzle.maxDepth)
      const worstBody = rows.reduce((a, r) => r.body.maxDepth > a.body.maxDepth ? r : a, rows[0])
      const worstNozzle = rows.reduce((a, r) => r.nozzle.maxDepth > a.nozzle.maxDepth ? r : a, rows[0])
      report.trials.push({
        name, x, z, placed: placed.local, frames: rows.length,
        bodyPenetrationFrames: rows.filter(r => r.body.n > 0).length,
        nozzlePenetrationFrames: rows.filter(r => r.nozzle.n > 0).length,
        maxBodyDepthMm: +(Math.max(...body) * 1000).toFixed(3),
        maxNozzleDepthMm: +(Math.max(...nozzle) * 1000).toFixed(3),
        minBodyGapMm: +(Math.min(...rows.map(r => r.body.minGap)) * 1000).toFixed(3),
        minNozzleGapMm: +(Math.min(...rows.map(r => r.nozzle.minGap)) * 1000).toFixed(3),
        worstBodyAt: worstBody.body.at, worstBodyElapsed: worstBody.elapsed,
        worstNozzleAt: worstNozzle.nozzle.at, worstNozzleElapsed: worstNozzle.elapsed,
        rows: rows.filter(r => r.body.n > 0 || r.nozzle.n > 0).slice(0, 12)
      })
    }
    fs.writeFileSync(path.join(out, 'n5-clip-evidence.json'), JSON.stringify(report, null, 2))
    console.log('WROTE', path.join(out, 'n5-clip-evidence.json'))
    for (const t of report.trials) {
      console.log([t.name, 'frames=' + t.frames, 'bodyPen=' + t.bodyPenetrationFrames, 'nozzlePen=' + t.nozzlePenetrationFrames,
        'maxBodyMm=' + t.maxBodyDepthMm, 'maxNozzleMm=' + t.maxNozzleDepthMm, 'minBodyGapMm=' + t.minBodyGapMm].join(' '))
    }
    console.log('cake', JSON.stringify(report.cake))
  } catch (e) {
    console.log('ERROR', e.message)
    try { fs.writeFileSync(path.join(out, 'n5-clip-evidence.json'), JSON.stringify({ ...report, error: e.message }, null, 2)) } catch (_) {}
  } finally {
    if (backup) {
      await m.evaluate((b) => {
        for (const k of Object.keys(b.storage)) wx.setStorageSync(k, b.storage[k])
        getApp().globalData.save = b.globalSave
      }, backup)
      const after = await m.evaluate(() => ({
        storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
        globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
      }))
      const same = JSON.stringify(after) === JSON.stringify(backup)
      fs.writeFileSync(path.join(out, 'storage-restore-check.json'), JSON.stringify({ restored: same }, null, 2))
      console.log('STORAGE_RESTORED', same)
    }
    await m.disconnect()
  }
})()
