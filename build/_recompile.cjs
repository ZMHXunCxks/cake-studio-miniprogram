const automator = require('./node_modules/miniprogram-automator')
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try { await m.compile(); console.log('COMPILED') } catch (e) { console.log('compile fail:', e.message.slice(0, 120)) }
  await m.disconnect()
})()
