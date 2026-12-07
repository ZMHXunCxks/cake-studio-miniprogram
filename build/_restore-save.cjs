// 恢复用户真实存档：把 4472 金币 / Lv.5 那份写回 storage，并删除探针写入的假断点
// 用法：node build/_restore-save.cjs            （写入 + 验证）
//       node build/_restore-save.cjs --dry      （只读对比，不写）
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))

// 用户真实存档（来源：开发者工具本地存储 storage_1487820085_*.json，2026-12-07 01:31）
const REAL_SAVE = {
  coins: 4472,
  level: 5,
  exp: 93,
  unlocked: ['base_round', 'cream_vanilla', 'candle'],
  completedOrders: 13,
  bestScore: 100,
  totalCakes: 13,
  ratingCount: 9,
  totalScore: 802,
  starterRewardClaimed: true,
  starterRewardNotice: false,
  soundOn: true,
  quality: 'auto',
  owned: ['wallArt', 'catCloseArt', 'catLoungeArt', 'banana', 'cookie', 'bow', 'cabinet', 'chocolate', 'bunny', 'jam', 'pudding', 'plaque', 'macaron', 'pineapple', 'peach', 'figure', 'heartPick'],
  inventory: { chocolate: 2, jam: 0, kiwi: 0, banana: 1, peach: 1, pineapple: 2, cookie: 0, pudding: 1 },
  envOn: { wallArt: true, catCloseArt: true, catLoungeArt: true, cabinet: true },
  artPositions: { wallArt: { x: -1.818, y: 1.9889 } }
}

const dry = process.argv.includes('--dry')

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/home/home')
    await wait(2000)

    const before = await m.evaluate(() => {
      const raw = wx.getStorageSync('cake_studio_save_v1')
      const s = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null
      const cp = wx.getStorageSync('cake_studio_checkpoint')
      return {
        keys: wx.getStorageInfoSync().keys,
        save: s && { coins: s.coins, level: s.level, totalCakes: s.totalCakes, completedOrders: s.completedOrders, owned: (s.owned || []).length },
        checkpoint: cp ? (typeof cp === 'string' ? JSON.parse(cp).phase : cp.phase) : null
      }
    })
    console.log('BEFORE', JSON.stringify(before))

    if (dry) { await m.disconnect(); return }

    const after = await m.evaluate((real) => {
      wx.setStorageSync('cake_studio_save_v1', JSON.stringify(real))
      wx.removeStorageSync('cake_studio_checkpoint')
      const raw = wx.getStorageSync('cake_studio_save_v1')
      const s = JSON.parse(raw)
      return {
        keys: wx.getStorageInfoSync().keys,
        save: { coins: s.coins, level: s.level, totalCakes: s.totalCakes, completedOrders: s.completedOrders, owned: (s.owned || []).length },
        checkpoint: wx.getStorageSync('cake_studio_checkpoint') || null
      }
    }, REAL_SAVE)
    console.log('AFTER ', JSON.stringify(after))

    // 重载首页，让 globalData.save 重新读取，并截图确认
    await m.reLaunch('/pages/home/home')
    await wait(2500)
    const shot = 'build/_storage-backup-20261207/restored-home.png'
    await m.screenshot({ path: shot })
    const home = await m.evaluate(() => {
      const app = getApp()
      const s = app.globalData.save
      return s ? { coins: s.coins, level: s.level, totalCakes: s.totalCakes, owned: (s.owned || []).length } : null
    })
    console.log('HOME  ', JSON.stringify(home))
    console.log('SHOT  ', shot)
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
