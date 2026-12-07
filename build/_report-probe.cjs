// 探针：整页截图（含 WXML 浮层）落到文件
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const wait = ms => new Promise(r => setTimeout(r, ms))
const out = path.join(__dirname, 'report-20261207')
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await m.reLaunch('/pages/home/home')
    await wait(2500)
    const res = await m.screenshot({ path: path.join(out, 'probe-home.png') })
    const file = path.join(out, 'probe-home.png')
    console.log('returned type:', typeof res, res && res.constructor && res.constructor.name)
    console.log('exists:', fs.existsSync(file), fs.existsSync(file) ? fs.statSync(file).size : 0)
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
