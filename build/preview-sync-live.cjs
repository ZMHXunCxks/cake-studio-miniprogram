// 试摆页与厨房同步取证：node build/preview-sync-live.cjs
// 试摆不写存档；本脚本只读场景状态与截图，不购买、不改商品键。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = n => path.join(__dirname, 'preview-sync-' + n)
const write = (n, v) => fs.writeFileSync(out(n), JSON.stringify(v, null, 2))
const wait = ms => new Promise(r => setTimeout(r, ms))

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) {
    const v = await m.evaluate(fn)
    if (v) return v
    await wait(100)
  }
  throw Error('Timeout: ' + label)
}

const KEYS = [
  { key: 'wallArt', mode: '厨房试摆（挂画）' },
  { key: 'bunting', mode: '厨房试摆（三角旗）' },
  { key: 'cabinet', mode: '厨房试摆（冰箱）' }
]

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { startedAt: new Date().toISOString(), checks: [], exceptions: [], pages: [] }
  const check = (name, pass, data) => {
    report.checks.push({ name, pass: !!pass, data })
    console.log((pass ? 'PASS  ' : 'FAIL  ') + name)
    if (!pass) throw Error(name)
  }
  try {
    m.on('exception', e => report.exceptions.push(e))
    report.device = await m.systemInfo()

    for (const item of KEYS) {
      await m.reLaunch('/pages/kitchen/preview?key=' + item.key)
      await until(m, () => {
        const p = getCurrentPages().pop()
        return p.data.ready && p.scene && p.webglRenderer && !p.data.error
      }, item.key + ' ready')

      const state = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const has = n => !!p.scene.getObjectByName(n)
        return {
          environment: p.data.environment,
          error: p.data.error,
          unifiedCount: p.unifiedCount,
          labelCount: p.labelCount,
          hasEnvMap: !!p.scene.environment,
          hasSunPatch: has('sun-patch'),
          hasWallGlow: has('wall-glow'),
          hasPlant: has('plant') || !!p.plantDecor,
          hasRoundover: has('counter-front-roundover'),
          hasShelfLabels: (() => {
            let n = 0
            p.scene.traverse(o => { if (/^package-label-/.test(o.name || '')) n++ })
            return n
          })(),
          woodTextured: (() => {
            let n = 0
            p.scene.traverse(o => { if (o.isMesh && o.material && o.material.map && /warm_oak|oak_edge|sage_wood|kraft_paper/.test(o.material.name || '')) n++ })
            return n
          })(),
          decorChildren: p.decorGroup ? p.decorGroup.children.map(o => o.name || o.type) : [],
          drawCalls: (() => { p.renderPreview(); return p.webglRenderer.info.render.calls })(),
          triangles: p.webglRenderer.info.render.triangles
        }
      })
      const png = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        p.renderPreview()
        return p.canvas.toDataURL('image/png')
      })
      fs.writeFileSync(out(item.key + '.png'), Buffer.from(png.split(',')[1], 'base64'))
      state.file = 'build/preview-sync-' + item.key + '.png'
      state.mode = item.mode
      report.pages.push(state)

      check(item.key + ' 木纹/牛皮纸材质已统一', state.unifiedCount > 0 && state.woodTextured > 0, { unifiedCount: state.unifiedCount, woodTextured: state.woodTextured })
      check(item.key + ' 桌板前缘收口已建', state.hasRoundover, null)
      check(item.key + ' 货架标签已贴', state.labelCount > 0 && state.hasShelfLabels > 0, { labelCount: state.labelCount, labels: state.hasShelfLabels })
      check(item.key + ' 环境反射已启用', state.hasEnvMap, null)
      check(item.key + ' 桌面窗光斑与墙面暖光已建', state.hasSunPatch && state.hasWallGlow, { sunPatch: state.hasSunPatch, wallGlow: state.hasWallGlow })
      check(item.key + ' 绿植已加载', state.hasPlant, null)
      check(item.key + ' 绘制调用不超过 100', state.drawCalls <= 100, state.drawCalls)
    }

    // 蛋糕试摆模式同样应带上材质与光照。
    await m.reLaunch('/pages/kitchen/preview?key=figure')
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.scene && !p.data.error
    }, 'cake mode ready')
    const cake = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.renderPreview()
      return {
        environment: p.data.environment,
        unifiedCount: p.unifiedCount,
        hasEnvMap: !!p.scene.environment,
        hasSunPatch: !!p.scene.getObjectByName('sun-patch'),
        drawCalls: p.webglRenderer.info.render.calls,
        png: p.canvas.toDataURL('image/png')
      }
    })
    fs.writeFileSync(out('cake-mode.png'), Buffer.from(cake.png.split(',')[1], 'base64'))
    delete cake.png
    cake.file = 'build/preview-sync-cake-mode.png'
    report.pages.push({ mode: '蛋糕试摆', ...cake })
    check('蛋糕试摆同样带材质统一与环境反射', cake.unifiedCount > 0 && cake.hasEnvMap && cake.hasSunPatch, cake)
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    console.error(e.stack)
    process.exitCode = 1
  } finally {
    report.finishedAt = new Date().toISOString()
    write('live.json', report)
    await m.disconnect()
    console.log(JSON.stringify({
      passed: report.checks.filter(c => c.pass).length,
      total: report.checks.length,
      error: report.error,
      exceptions: report.exceptions.length
    }))
  }
})()
