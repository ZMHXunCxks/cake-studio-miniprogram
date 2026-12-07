// 第三轮：把被验证脚本覆盖的断点恢复成第二轮备份里的原值，并逐键核对
const automator = require('./node_modules/miniprogram-automator')
const fs = require('fs'), path = require('path')
const backupFile = path.join(__dirname, 'r2-20261207/save-backup/storage-before.json')
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const before = JSON.parse(fs.readFileSync(backupFile, 'utf8'))
    await m.reLaunch('/pages/home/home')
    await new Promise(r => setTimeout(r, 1500))
    await m.evaluate((entries) => {
      for (const [k, v] of entries) wx.setStorageSync(k, v)
    }, Object.entries(before))
    await m.reLaunch('/pages/home/home')
    await new Promise(r => setTimeout(r, 2000))
    const dump = await m.evaluate(() => {
      const keys = wx.getStorageInfoSync().keys
      const out = {}
      for (const k of keys) out[k] = wx.getStorageSync(k)
      return out
    })
    let allSame = true
    for (const k of new Set([...Object.keys(before), ...Object.keys(dump)])) {
      const a = JSON.stringify(before[k]), b = JSON.stringify(dump[k])
      if (a !== b) { allSame = false; console.log('不同', k) }
    }
    console.log(allSame ? '恢复完成：全部键与备份一致' : '仍有差异')
    const cp = dump.cake_studio_checkpoint
    console.log('断点阶段', cp && JSON.parse(cp).phase)
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
