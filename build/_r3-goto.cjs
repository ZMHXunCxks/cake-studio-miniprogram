// reLaunch 到厨房页并等待 3D 就绪
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))
;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    await mp.reLaunch('/pages/kitchen/kitchen')
    await new Promise(r => setTimeout(r, 12000))
    const p = await mp.currentPage()
    console.log('path', p.path)
    // 等待 3D 场景标志
    for (let i = 0; i < 10; i++) {
      const ready = await mp.evaluate(() => {
        const pg = getCurrentPages().pop()
        return { hasScene: !!pg.scene, hasRenderer: !!pg.renderer, loading: !!pg._loading }
      })
      console.log('ready?', JSON.stringify(ready))
      if (ready.hasScene) break
      await new Promise(r => setTimeout(r, 3000))
    }
  } catch (e) { console.log('FAIL', e.message) }
  finally { await mp.disconnect() }
})()
