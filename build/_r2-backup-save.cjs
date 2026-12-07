// R2 取证前备份存档（第一轮踩过污染坑）
const automator = require('./node_modules/miniprogram-automator')
const fs = require('fs'), path = require('path')
const outDir = path.join(__dirname, 'r2-20261207/save-backup')
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/home/home')
    await new Promise(r => setTimeout(r, 2000))
    const dump = await m.evaluate(() => {
      const keys = wx.getStorageInfoSync().keys
      const out = {}
      for (const k of keys) out[k] = wx.getStorageSync(k)
      return out
    })
    fs.writeFileSync(path.join(outDir, 'storage-before.json'), JSON.stringify(dump, null, 1))
    const s = dump.cake_studio_save_v1
    console.log('已备份。金币', s.coins, '等级', s.level, '蛋糕数', s.totalCakes, '已购', (s.owned || []).length)
    console.log('断点阶段', dump.cake_studio_checkpoint && dump.cake_studio_checkpoint.phase)
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
