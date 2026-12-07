const automator = require('./node_modules/miniprogram-automator')
;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const n = m.native
    console.log('native type:', typeof n)
    if (n) console.log('native keys:', Object.keys(n).slice(0, 30).join(' '))
  } catch (e) { console.log('ERR', e.message) }
  await m.disconnect()
})()
