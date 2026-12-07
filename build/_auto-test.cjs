const automator = require('./node_modules/miniprogram-automator')
;(async () => {
  try {
    const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
    const page = await m.currentPage()
    console.log('CONNECTED route=', page.route)
    await m.disconnect()
  } catch (e) { console.log('FAIL', e.message.slice(0, 200)) }
})()
