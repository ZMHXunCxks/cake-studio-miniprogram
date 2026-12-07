// 第五轮只读排查探针：实测 ①开门期间镜头朝向 ②倒面糊曲线 ③装饰阶段被写字通道拦的范围
// 不改任何项目代码；会改写存档断点，脚本开头备份、结尾由 _r3-storage-restore.cjs 恢复。
const path = require('path')
const fs = require('fs')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'r5-20261207')
const wait = ms => new Promise(r => setTimeout(r, ms))
fs.mkdirSync(out, { recursive: true })

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const log = {}
  try {
    // ---- 备份存档（不 reLaunch，直接在当前页读，避免跳转超时）----
    const dump = await m.evaluate(() => {
      const keys = wx.getStorageInfoSync().keys
      const o = {}
      for (const k of keys) o[k] = wx.getStorageSync(k)
      return o
    })
    fs.writeFileSync(path.join(out, 'storage-before.json'), JSON.stringify(dump, null, 1))
    console.log('存档已备份，键：', Object.keys(dump).join(','))

    // ---- 进厨房（本机 reLaunch 会超时，用 navigateTo）----
    const cur = await m.currentPage()
    if (!cur.path.includes('kitchen')) await m.navigateTo('/pages/kitchen/kitchen')
    const t0 = Date.now()
    while (Date.now() - t0 < 40000) {
      const ok = await m.evaluate(() => { const p = getCurrentPages().pop(); return !!(p && p.data && p.data.ready && p.kitchenAssets) })
      if (ok) break
      await wait(150)
    }
    console.log('厨房就绪')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)

    const snap = () => m.evaluate(() => {
      const p = getCurrentPages().pop()
      return {
        phase: p.data.phase,
        yaw: +p.camera.rotation.y.toFixed(4),
        pitch: +p.camera.rotation.x.toFixed(4),
        cam: p.camera.position.toArray().map(v => +v.toFixed(4)),
        move: !!p.cameraMove,
        ovenFocus: !!p._ovenFocus,
        door: p._ovenDoor ? +p._ovenDoor.rotation.x.toFixed(4) : null,
        ovenAnim: p._ovenAnim ? p._ovenAnim.kind : null,
        pouring: !!p._pourAnim,
        bowlRotZ: +p.bowlA.group.rotation.z.toFixed(4),
        bowlPos: p.bowlA.group.position.toArray().map(v => +v.toFixed(4)),
        level: p.bowlA.contents.finalBatter.userData.fill ? +p.bowlA.contents.finalBatter.userData.fill.level.toFixed(4) : null,
        cakeScaleY: +p.cake.scale.y.toFixed(4),
        stream: !!(p._batterStream && p._batterStream.points.visible),
        streamSize: p._batterStream ? p._batterStream.points.material.size : null,
        err: p.lastRenderError || null
      }
    })

    // ---- ② 倒面糊曲线 ----
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'foldReady', subStep: 5, stirProgress: 0, tip: '蛋白霜直立尖角，打发到位' })
    })
    await wait(1600)
    await m.evaluate(() => { getCurrentPages().pop().onFoldTap() })
    await wait(1600)
    await m.evaluate(() => { getCurrentPages().pop().completeStir() })
    const pourCurve = []
    const pStart = Date.now()
    while (Date.now() - pStart < 5200) {
      const s = await snap()
      pourCurve.push({ t: Date.now() - pStart, ...s })
      await wait(120)
    }
    log.pourCurve = pourCurve
    console.log('倒面糊采样数', pourCurve.length)
    const pouring = pourCurve.filter(s => s.pouring)
    console.log('倒面糊阶段：碗倾角', pouring.length ? [pouring[0].bowlRotZ, pouring[pouring.length - 1].bowlRotZ] : '无',
      '液面', pouring.length ? [pouring[0].level, pouring[pouring.length - 1].level] : '无',
      '模具', pouring.length ? [pouring[0].cakeScaleY, pouring[pouring.length - 1].cakeScaleY] : '无')
    console.log('液柱粒径', pouring.length ? pouring[0].streamSize : '无')

    // ---- ① 开门期间镜头 ----
    await m.evaluate(() => { getCurrentPages().pop().onBake() })
    const ovenCurve = []
    const oStart = Date.now()
    while (Date.now() - oStart < 4200) {
      const s = await snap()
      ovenCurve.push({ t: Date.now() - oStart, ...s })
      await wait(120)
    }
    log.ovenCurve = ovenCurve
    console.log('入炉采样：')
    ovenCurve.filter((s, i) => i % 3 === 0).forEach(s => console.log('  t=' + s.t, 'phase=' + s.phase, 'door=' + s.door, 'yaw=' + s.yaw, 'pitch=' + s.pitch, 'cam=' + JSON.stringify(s.cam), 'move=' + s.move, 'focus=' + s.ovenFocus))
    const yaws = ovenCurve.map(s => s.yaw)
    console.log('入炉期间 yaw 范围', Math.min(...yaws), '→', Math.max(...yaws))
    const base = await m.evaluate(() => { const p = getCurrentPages().pop(); return { baseYaw: +p.baseYaw.toFixed(4), basePitch: +p.basePitch.toFixed(4), home: p.cameraHome.toArray().map(v => +v.toFixed(4)) } })
    console.log('默认朝向', JSON.stringify(base))
    log.base = base

    // ---- ③ 装饰阶段：写字通道拦截范围 ----
    await wait(6000) // 等烘烤+出炉+冷却走完
    const phaseNow = await m.evaluate(() => getCurrentPages().pop().data.phase)
    console.log('烘烤后阶段', phaseNow)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'deco', decoCount: 0, stages: p.buildStagesFor('deco'), tip: '点蛋糕放装饰' }, '装饰')
    })
    await wait(1800)
    const lane = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const decoType = p.data.decoType
      const rows = []
      // 在顶面局部坐标上扫点，统计被拦原因
      for (let z = -0.14; z <= 0.141; z += 0.02) {
        const row = []
        for (let x = -0.14; x <= 0.141; x += 0.02) {
          const local = new V(x, 0.146, z)
          if (Math.hypot(x, z) > 0.15) { row.push('.'); continue }
          const r = p.spotBlockReason(local)
          row.push(r === '' ? 'O' : r === 'OUT' ? 'x' : (r.indexOf('写字') >= 0 ? 'W' : 'C'))
        }
        rows.push({ z: +z.toFixed(2), row: row.join('') })
      }
      return { decoType, radius: p.spotRadius(), rows, wishBearing: p.wishBearing, turntableY: +p.turntable.rotation.y.toFixed(4) }
    })
    log.lane = lane
    console.log('装饰类型', lane.decoType, '半径', lane.radius, 'wishBearing', lane.wishBearing, '转盘', lane.turntableY)
    console.log('顶面落点图（O=可放 W=写字通道 C=太挤 x=出界 .=蛋糕外；行=z 从远到近，列=x 从左到右）')
    lane.rows.forEach(r => console.log('  z=' + r.z + ' ' + r.row))

    // 统计通道占可放区域比例
    let ok = 0, w = 0, c = 0
    lane.rows.forEach(r => { for (const ch of r.row) { if (ch === 'O') ok++; else if (ch === 'W') w++; else if (ch === 'C') c++ } })
    console.log('可放', ok, '写字通道拦', w, '太挤', c, '通道占可放区比例', (w / (ok + w)).toFixed(3))
    log.laneStats = { ok, w, c, ratio: +(w / (ok + w)).toFixed(3) }

    // 装饰阶段实际点一下通道中心，看提示
    const tapRes = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const world = p.decoGroup.localToWorld(new V(0, 0.146, 0.01))
      const n = world.project(p.camera)
      const x = Math.round((n.x * 0.5 + 0.5) * p.width), y = Math.round((1 - (n.y * 0.5 + 0.5)) * p.height)
      const hit = p.finishingHit({ x, y })
      const local = hit ? p.decoGroup.worldToLocal(hit.point.clone()) : null
      return { x, y, hit: !!hit, reason: local ? p.spotBlockReason(local) : 'no-hit', local: local ? [+local.x.toFixed(4), +local.y.toFixed(4), +local.z.toFixed(4)] : null }
    })
    console.log('点通道中心', JSON.stringify(tapRes))
    log.tapCenter = tapRes

    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  fs.writeFileSync(path.join(out, 'probe.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
