// 报告用图：逐项抓「修复后」与「模拟修复前」对比图。
// 原则：
//   1. 全程先备份 storage 与 globalData.save，结束恢复并逐项核对；
//   2. 「模拟修复前」= 在运行时把该轮改动临时关掉（不改源码），用于对照；
//   3. 任何一项失败不影响其他项，最后统一汇总。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'report-20261207')
fs.mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(150) }
  throw Error('Timeout: ' + label)
}
// 3D 画面：只截 WebGL 画布
async function canvasShot(m, name) {
  const png = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    return p.canvas.toDataURL('image/png')
  })
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(png.split(',')[1], 'base64'))
}
// 整页：含 WXML 浮层（弹窗、首页）
async function pageShot(m, name) {
  await m.screenshot({ path: path.join(out, name + '.png') })
}

const results = []
const step = async (name, fn) => {
  try { await fn(); results.push('OK   ' + name) }
  catch (e) { results.push('FAIL ' + name + ' -> ' + e.message.slice(0, 120)) }
}

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  let backup = null
  try {
    backup = await m.evaluate(() => ({
      storage: Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)])),
      globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
    }))

    // ---------- N11 首页底部文案 ----------
    await step('N11 首页', async () => {
      await m.reLaunch('/pages/home/home')
      await wait(2500)
      await pageShot(m, 'n11-home-after')
    })

    // ---------- 厨房页各项 ----------
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'kitchen ready')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(600)

    // N4 全屋机位
    await step('N4 全屋机位', async () => {
      await m.evaluate(() => { const p = getCurrentPages().pop(); p.setViewPreset('room') })
      await wait(500)
      await canvasShot(m, 'n4-room-after')
      await m.evaluate(() => { const p = getCurrentPages().pop(); p.setViewPreset('wide') })
      await wait(400)
      await canvasShot(m, 'n4-wide-reference')
    })

    // N6 完成弹窗
    await step('N6 完成弹窗', async () => {
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false)
        p.setData({
          phase: 'result', score: 92, stars: 3, coinsEarned: 168,
          leveledUp: true, level: 6,
          resultModalOpen: true, resultModalLeaving: false, admireMode: false,
          tip: '出品完成！点「再接一单」开始新的订单'
        })
      })
      await wait(900)
      await pageShot(m, 'n6-modal-after')
      // 模拟修复前：没有弹窗，直接是操作面板里的结果区
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.setData({ resultModalOpen: false, leveledUp: false })
      })
      await wait(600)
      await pageShot(m, 'n6-modal-before')
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.setData({ resultModalOpen: true, admireMode: false })
      })
      await wait(300)
      await m.evaluate(() => getCurrentPages().pop().onCloseResultModal())
      await wait(700)
      await pageShot(m, 'n6-admire-after')
    })

    // ---------- 试摆页：N8 / N10 ----------
    await m.reLaunch('/pages/kitchen/preview')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.context }, 'preview ready')
    await wait(600)

    await step('N8 试夹心', async () => {
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.setData({ environment: false, layer: true })
        p.configureCake()
        p.onPresetView({ currentTarget: { dataset: { view: 'top' } } })
      })
      await wait(700)
      await canvasShot(m, 'n8-trial-after')
      // 模拟修复前：只有一片裸胚 + 一层夹心
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const c = p.context
        c.slices.forEach((slice, index) => { slice.visible = index === 0 })
        c.fillings[1].smooth.visible = false
        c.fillings[1].ridge.visible = false
      })
      await wait(400)
      await canvasShot(m, 'n8-trial-before')
      await m.evaluate(() => { const p = getCurrentPages().pop(); p.configureCake() })
    })

    await step('N10 试摆挪画', async () => {
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.setData({ environment: true, layer: false, placed: true })
        p.onToggleArt()
        p.onPresetView({ currentTarget: { dataset: { view: 'wide' } } })
      })
      await wait(900)
      // 进入挪位置模式并拖到新位置
      const moved = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const V = p.camera.position.constructor
        const frame = p.decorGroup.children.find(o => o.name && /Art|art/.test(o.name)) || p.decorGroup.children[0]
        if (!frame) return { ok: false, reason: 'no frame' }
        const world = frame.getWorldPosition(new V())
        const v = world.clone().project(p.camera)
        const t = { x: (v.x * .5 + .5) * p.width, y: (1 - (v.y * .5 + .5)) * p.height }
        const started = p.beginTrialArtDrag(t)
        if (!started) return { ok: false, reason: 'begin failed', name: frame.name }
        p.previewTrialArtAt({ x: t.x + 40, y: t.y - 26 })
        p.renderPreview()
        return { ok: true, key: p.data.artMovingKey, artMoving: p.data.artMoving }
      })
      if (!moved.ok) throw Error(JSON.stringify(moved))
      await wait(500)
      await canvasShot(m, 'n10-art-moving-after')
      await m.evaluate(() => { const p = getCurrentPages().pop(); p.cancelTrialArtDrag() })
      await wait(300)
      await canvasShot(m, 'n10-art-before')
      // 全屋预设
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.onPresetView({ currentTarget: { dataset: { view: 'room' } } })
      })
      await wait(500)
      await canvasShot(m, 'n10-room-preset')
    })

    // ---------- 恢复存档并核对 ----------
    const check = await m.evaluate((backup) => {
      const app = getApp()
      app.globalData.save = backup.globalSave
      for (const [k, v] of Object.entries(backup.storage)) wx.setStorageSync(k, v)
      const now = Object.fromEntries(wx.getStorageInfoSync().keys.map(k => [k, wx.getStorageSync(k)]))
      const same = JSON.stringify(now) === JSON.stringify(backup.storage)
      const saveSame = JSON.stringify(app.globalData.save) === JSON.stringify(backup.globalSave)
      return { storageSame: same, saveSame, keys: Object.keys(now).length }
    }, backup)
    console.log('STORAGE_RESTORED', JSON.stringify(check))
  } catch (e) {
    console.log('FATAL', e.message)
  } finally {
    console.log(results.join('\n'))
    await m.disconnect()
  }
})()
