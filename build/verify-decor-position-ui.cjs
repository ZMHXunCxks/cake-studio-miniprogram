const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const automator = require('miniprogram-automator')
const { ART_LAYOUT, canPlaceArt } = require('../miniprogram/core/decor-positions.js')

const out = path.resolve('C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/evidence-decor-position-20261201')
fs.mkdirSync(out, { recursive: true })
const report = { checks: [], exceptions: [], positions: {}, device: null }
const check = (name, value, detail) => {
  report.checks.push({ name, pass: !!value, detail })
  console.log(value ? 'PASS' : 'FAIL', name)
  assert.ok(value, name)
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(fn, label, ms = 16000) {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (await fn()) return
    await wait(200)
  }
  throw new Error('等待超时：' + label)
}

function choosePoint(key, positions, keys) {
  const base = ART_LAYOUT[key]
  const candidates = []
  for (let y = 1.02; y <= 1.78; y += .04) {
    for (let x = -1.55; x <= 1.55; x += .05) {
      if (Math.hypot(x - base.x, y - base.y) < .10) continue
      if (canPlaceArt(key, x, y, positions, keys)) candidates.push({ x, y, distance: Math.hypot(x-base.x,y-base.y) })
    }
  }
  candidates.sort((a,b) => a.distance-b.distance)
  return candidates[0]
}

let m, snapshot
async function readSave() {
  return m.evaluate(() => ({
    save: wx.getStorageSync('cake_studio_save_v1'),
    checkpoint: wx.getStorageSync('cake_studio_checkpoint'),
    globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
  }))
}
async function restore() {
  if (!snapshot) return
  await m.reLaunch('/pages/home/home')
  const write = () => m.evaluate(s => {
    getApp().globalData.save = s.globalSave
    for (const [key,value] of [['cake_studio_save_v1',s.save],['cake_studio_checkpoint',s.checkpoint]]) {
      if (value === '') wx.removeStorageSync(key)
      else wx.setStorageSync(key,value)
    }
  }, snapshot)
  await write()
  try { await m.reLaunch('/pages/home/home') } finally { await write() }
  const current = await readSave()
  check('当次用户存档逐项恢复', JSON.stringify(current) === JSON.stringify(snapshot))
}

;(async () => {
  m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  m.on('exception', error => report.exceptions.push(error))
  report.device = await m.systemInfo()
  snapshot = await readSave()
  fs.writeFileSync(path.join(out,'save-before-'+Date.now()+'.json'), JSON.stringify(snapshot,null,2))
  try {
    await m.reLaunch('/pages/home/home')
    const keys = Object.keys(ART_LAYOUT)
    await m.evaluate(keys => {
      const app = getApp(), save = app.globalData.save
      app.globalData.save = { ...save, owned: [...new Set((save.owned || []).concat(keys))], envOn: { ...save.envOn, ...Object.fromEntries(keys.map(key => [key,true])) }, artPositions: {} }
    }, keys)
    const page = await m.navigateTo('/pages/kitchen/kitchen')
    await until(() => page.data('ready'), '厨房加载')
    await (await page.$('.hud-decor')).tap()
    await until(() => page.data('decorPanelOpen'), '背景装饰面板')
    check('六幅已购挂画都显示改位置入口', (await page.$$('.decor-position')).length === 6)

    const positions = {}
    for (const [index,key] of keys.entries()) {
      console.log('CHECKING', key)
      const point = choosePoint(key, positions, keys)
      assert.ok(point, key + ' 找不到可用位置')
      const shelf = await page.$('.decor-shelf')
      await shelf.scrollTo(Math.max(0,index-1)*110,0)
      await wait(250)
      const button = await page.$('.decor-position[data-key="'+key+'"]')
      assert.ok(button, key + ' 找不到改位置按钮')
      await button.tap()
      await until(async () => (await page.data()).decorPlacementKey === key, key + ' 进入选位')
      const result = await m.evaluate(({ x,y }) => {
        const p = getCurrentPages().pop()
        p.frameWork(false)
        const target = p.camera.position.clone().set(x,y,-1.5).project(p.camera)
        const touch = { x: (target.x+1)*p.width/2, y: (1-target.y)*p.height/2 }
        p.onTouchStart({ touches: [touch] })
        p.onTouchEnd({ type: 'touchend' })
        const position = getApp().globalData.save.artPositions[p.decorPreviewKey]
        const frame = p.decorGroup.getObjectByName(p.decorPreviewKey)
        return { position, frame: frame && { x: frame.position.x, y: frame.position.y }, selecting: p.data.decorPlacementKey }
      }, point)
      check(key+' 点后墙保存并刷新挂画', !!result.position && !result.selecting &&
        Math.abs(result.position.x-point.x)<.035 && Math.abs(result.position.y-point.y)<.035 &&
        Math.abs(result.frame.x-result.position.x)<1e-6 && Math.abs(result.frame.y-result.position.y)<1e-6, result)
      positions[key] = result.position
      report.positions[key] = result.position
    }
    await (await page.$('.decor-shelf')).scrollTo(0,0)
    await wait(500)
    await (await page.$('.decor-action[data-key="wallArt"]')).tap()
    await until(() => m.evaluate(() => !getApp().globalData.save.envOn.wallArt), '撤下烘焙小画')
    const removed = await m.evaluate(point => {
      const p = getCurrentPages().pop(), save = getApp().globalData.save
      return { on: save.envOn.wallArt, inScene: !!p.decorGroup.getObjectByName('wallArt'), saved: save.artPositions.wallArt, expected: point }
    }, positions.wallArt)
    check('撤下挂画仍保留自定义位置', !removed.on && !removed.inScene &&
      removed.saved.x === removed.expected.x && removed.saved.y === removed.expected.y, removed)
    await (await page.$('.decor-action[data-key="wallArt"]')).tap()
    await until(() => m.evaluate(() => !!getApp().globalData.save.envOn.wallArt), '重新布置烘焙小画')
    check('重新布置回到自定义位置', await m.evaluate(point => {
      const p = getCurrentPages().pop(), save = getApp().globalData.save, frame = p.decorGroup.getObjectByName('wallArt')
      return save.envOn.wallArt && frame && frame.position.x === point.x && frame.position.y === point.y
    }, positions.wallArt))
    try {
      await m.screenshot({ path: path.join(out,'positions-saved.png') })
      report.screenshot = 'positions-saved.png'
    } catch (error) {
      report.screenshotError = error.message
    }
    await m.reLaunch('/pages/kitchen/kitchen')
    const reopened = await m.currentPage()
    await until(() => reopened.data('ready'), '厨房重进')
    check('退出重进六幅挂画位置仍在', await m.evaluate(expected => {
      const p = getCurrentPages().pop(), saved = getApp().globalData.save.artPositions
      return Object.keys(expected).every(key => {
        const frame = p.decorGroup.getObjectByName(key), point = expected[key]
        return frame && Math.abs(frame.position.x-point.x)<1e-6 && Math.abs(frame.position.y-point.y)<1e-6 &&
          saved[key] && Math.abs(saved[key].x-point.x)<1e-6
      })
    }, positions))
    const saveBeforePreview = await readSave()
    await m.navigateTo('/pages/kitchen/preview?key=wallArt')
    const preview = await m.currentPage()
    await until(() => preview.data('ready'), '商城试摆')
    check('试摆显示已保存的挂画位置', await m.evaluate(point => {
      const p = getCurrentPages().pop(), frame = p.decorGroup.getObjectByName('wallArt')
      return frame && Math.abs(frame.position.x-point.x)<1e-6 && Math.abs(frame.position.y-point.y)<1e-6
    }, positions.wallArt))
    await m.navigateBack()
    check('试摆退出不改变存档', JSON.stringify(await readSave()) === JSON.stringify(saveBeforePreview))
    check('本轮未捕获运行异常', report.exceptions.length === 0, report.exceptions)
    report.pass = true
  } finally {
    await restore()
    report.saveRestored = true
  }
})().catch(error => { report.pass = false; report.error = error.stack; console.error(error); process.exitCode = 1 })
  .finally(async () => { fs.writeFileSync(path.join(out,'verification-ui.json'), JSON.stringify(report,null,2)); if (m) await m.disconnect() })
