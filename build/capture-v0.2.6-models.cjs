const fs = require('node:fs')
const path = require('node:path')
const automator = require('miniprogram-automator')
const Jimp = require('jimp')
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const result = { version: '0.2.6', images: [], checks: [] }
let mini, snapshot
function check(name, pass) {
 result.checks.push({ name, pass })
 if (!pass) throw new Error(name)
 console.log('PASS', name)
}
async function frame(name) {
 const rendered = await mini.evaluate(() => {
  const page = getCurrentPages().pop()
  page.webglRenderer.render(page.scene, page.camera)
  const width = page.canvas.width, height = page.canvas.height
  const pixels = new Uint8Array(width * height * 4)
  page.gl.readPixels(0, 0, width, height, page.gl.RGBA, page.gl.UNSIGNED_BYTE, pixels)
  return { width, height, data: wx.arrayBufferToBase64(pixels.buffer) }
 })
 const image = new Jimp({ width: rendered.width, height: rendered.height, data: Buffer.from(rendered.data, 'base64') })
 const file = path.join(__dirname, 'v0.2.6-' + name + '.png')
 await image.flip(false, true).writeAsync(file)
 result.images.push(file)
}
async function launch(phase) {
 await mini.reLaunch('/pages/home/home')
 await mini.evaluate(phase => {
  const recipe = [
   { key: 'flour', name: '面粉', target: 120, poured: 120, confirmed: true },
   { key: 'milk', name: '牛奶', target: 60, poured: 60, confirmed: true },
   { key: 'oil', name: '玉米油', target: 40, poured: 40, confirmed: true },
   { key: 'eggs', name: '鸡蛋', target: 4, poured: 4, confirmed: true }
  ]
  const order = { fruit: 'strawberry', fruitName: '草莓', cream: 'white', creamName: '原味白', wish: '生日快乐' }
  wx.setStorageSync('cake_studio_checkpoint', JSON.stringify({
   phase, recipe, order, creamLayers: { fill1: 'white', fill2: 'white', coat: 'white' },
   fruitLayers: [{ strawberry: 4 }, { strawberry: 4 }], coatCoverage: 100
  }))
 }, phase)
 const page = await mini.reLaunch('/pages/kitchen/kitchen')
 for (let i = 0; i < 70; i++) {
  const ready = await mini.evaluate(() => {
   const p = getCurrentPages().pop()
   return p.data.ready && !!p.fruitAtlas && p.asmReady && (p.data.phase === 'pipe' || p.data.phase === 'fill2Pipe')
  })
  if (ready) break
  await delay(150)
 }
 await mini.evaluate(() => {
  const page = getCurrentPages().pop()
  if (page.stopLoop) { page.stopLoop(); page.stopLoop = null }
  page.frameWork(false)
 })
 return page
}
;(async () => {
 mini = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
 console.log('Capturing QA snapshot')
 snapshot = await mini.evaluate(() => ({
  save: wx.getStorageSync('cake_studio_save_v1'), checkpoint: wx.getStorageSync('cake_studio_checkpoint'),
  globalSave: JSON.parse(JSON.stringify(getApp().globalData.save))
 }))
 try {
  console.log('Checking topping geometry')
  await launch('pipe')
  await mini.evaluate(() => {
   const page = getCurrentPages().pop()
   page.setData({ phase: 'deco' })
   const keys = ['strawberry', 'mango', 'blueberry', 'chocolate', 'jam']
   keys.forEach((key, index) => {
    const fruit = page.createFruitModel(key)
    const angle = -Math.PI * .85 + index * Math.PI * 2 / keys.length
    fruit.position.set(Math.sin(angle) * .095, .1418, Math.cos(angle) * .095)
    page.decoGroup.add(fruit)
   })
   page.frameWork(false)
  })
  await frame('fruit-volume')
  await mini.evaluate(() => {
   const page = getCurrentPages().pop()
   const berry = page.decoGroup.children[0]
   berry.rotation.y += Math.PI * .70
   page.webglRenderer.render(page.scene, page.camera)
  })
  await frame('strawberry-volume-side')
  await launch('fill2Pipe')
  const pressure = await mini.evaluate(() => {
   const page = getCurrentPages().pop()
   const target = page.currentTargets()[0]
   const point = page.camera.position.clone().set(0, 0, .001)
   target.ridge.localToWorld(point)
   page.paintCream({ uv: { x: .5, y: .5 }, point }, target, 'pipe')
   page.creamStroke.release = null
   page.creamStroke.lastPaint = page.creamStroke.start
   page.advanceCreamStroke(page.creamStroke.start + 130)
   return page.bag.userData.pressure
  })
  check('第二层夹心的袋身正在实际收紧', pressure > .9)
  await frame('bag-pressure')
  const undo = await mini.evaluate(() => {
   const p = getCurrentPages().pop()
   p.setData({ phase: 'deco', decoCount: 1 })
   const toy = p.createDecorationModel('nailong')
   toy.userData.isDecoration = true
   p.decoGroup.add(toy)
   p.onUndoDecoration()
   return p.data.decoCount === 0 && !p.decoGroup.children.includes(toy)
  })
  check('撤销糖偶会释放位置并更新数量', undo)
 } finally {
  await mini.reLaunch('/pages/home/home')
  await mini.evaluate(s => {
   getApp().globalData.save = s.globalSave
   for (const [key, value] of [['cake_studio_save_v1', s.save], ['cake_studio_checkpoint', s.checkpoint]]) {
    if (value) wx.setStorageSync(key, value)
    else wx.removeStorageSync(key)
   }
   const p = getCurrentPages().pop()
   p.setData({ coins: s.globalSave.coins, completedOrders: s.globalSave.completedOrders,
    level: s.globalSave.level, starterRewardNotice: !!s.globalSave.starterRewardNotice })
  }, snapshot)
  check('专项截图检查后存档一致', await mini.evaluate(s =>
   JSON.stringify(getApp().globalData.save) === JSON.stringify(s.globalSave) &&
   (wx.getStorageSync('cake_studio_save_v1') || '') === (s.save || '') &&
   (wx.getStorageSync('cake_studio_checkpoint') || '') === (s.checkpoint || ''), snapshot))
 }
 result.pass = true
})().catch(error => { result.pass = false; result.error = error.stack; console.error(error); process.exitCode = 1 })
 .finally(async () => {
  fs.writeFileSync(path.join(__dirname, 'verification-v0.2.6-models.json'), JSON.stringify(result, null, 2))
  if (mini) await mini.disconnect()
 })
