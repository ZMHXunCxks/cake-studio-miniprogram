// 只读检查：当前 storage 的键与关键字段（不改任何数据）
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/home/home')
    await wait(2500)
    const info = await m.evaluate(() => {
      const keys = wx.getStorageInfoSync().keys
      const out = { keys, values: {} }
      for (const k of keys) {
        const v = wx.getStorageSync(k)
        if (typeof v === 'string' && v.length > 400) {
          try {
            const parsed = JSON.parse(v)
            out.values[k] = { _type: 'json', phase: parsed.phase, sliceCount: parsed.sliceCount, fruitLayers: parsed.fruitLayers, creamLayers: parsed.creamLayers, keys: Object.keys(parsed) }
          } catch (e) { out.values[k] = { _type: 'string', length: v.length, head: v.slice(0, 120) } }
        } else {
          out.values[k] = v && typeof v === 'object' ? { _type: 'object', keys: Object.keys(v).slice(0, 20) } : v
        }
      }
      const save = getApp().globalData.save
      out.saveSummary = save ? { coins: save.coins, level: save.level, ownedCount: (save.owned || []).length, artPositions: save.artPositions ? Object.keys(save.artPositions).length : 0, keys: Object.keys(save) } : null
      return out
    })
    console.log(JSON.stringify(info, null, 1))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
