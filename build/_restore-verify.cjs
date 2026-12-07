// 验证：把 globalData 与 storage 同步后重载首页截图（storage 已在上一步写回）
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.evaluate(() => {
      const raw = wx.getStorageSync('cake_studio_save_v1')
      getApp().globalData.save = JSON.parse(raw)
    })
    await m.reLaunch('/pages/home/home')
    await wait(2500)
    const shot = 'build/_storage-backup-20261207/restored-home.png'
    await m.screenshot({ path: shot })
    const home = await m.evaluate(() => {
      const s = getApp().globalData.save
      const keys = wx.getStorageInfoSync().keys
      return { coins: s.coins, level: s.level, totalCakes: s.totalCakes, completedOrders: s.completedOrders, ratingCount: s.ratingCount, totalScore: s.totalScore, owned: s.owned.length, keys }
    })
    console.log('HOME', JSON.stringify(home))
    console.log('SHOT', shot)
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
