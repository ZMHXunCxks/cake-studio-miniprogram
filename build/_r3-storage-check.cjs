// 第三轮：核对存档是否被验证脚本改写，并与第二轮备份比对
const automator = require('./node_modules/miniprogram-automator')
const fs = require('fs'), path = require('path')
const backupFile = path.join(__dirname, 'r2-20261207/save-backup/storage-before.json')
const outDir = path.join(__dirname, 'r3-20261207')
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
    fs.mkdirSync(outDir, { recursive: true })
    fs.writeFileSync(path.join(outDir, 'storage-now.json'), JSON.stringify(dump, null, 1))
    const before = JSON.parse(fs.readFileSync(backupFile, 'utf8'))
    const keys = new Set([...Object.keys(before), ...Object.keys(dump)])
    for (const k of keys) {
      const a = JSON.stringify(before[k]), b = JSON.stringify(dump[k])
      console.log((a === b ? '一致  ' : '不同  ') + k)
      if (a !== b) {
        console.log('  备份:', (a || 'undefined').slice(0, 200))
        console.log('  现在:', (b || 'undefined').slice(0, 200))
      }
    }
    const s = dump.cake_studio_save_v1
    if (s) console.log('现在 金币', s.coins, '等级', s.level, '蛋糕数', s.totalCakes, '已购', (s.owned || []).length)
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
