// 调试：整页截图 m.screenshot 是否可用
const path = require('path')
const { connect, enterKitchen, shotPage, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await wait(500)
    console.log('开始截图')
    const t0 = Date.now()
    await shotPage(m, path.join(out, 'shot-test.png'))
    console.log('截图完成', Date.now() - t0, 'ms')
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
