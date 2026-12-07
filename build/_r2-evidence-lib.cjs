// 第二轮取证公共工具：连模拟器、进厨房、截 WebGL 帧、截整页（含 HUD）。
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')

const wait = ms => new Promise(r => setTimeout(r, ms))

async function connect() {
  return automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
}

// 进厨房页并等到初始化完成
async function enterKitchen(m) {
  await m.reLaunch('/pages/kitchen/kitchen')
  const start = Date.now()
  while (Date.now() - start < 40000) {
    const ok = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return !!(p && p.data && p.data.ready && p.kitchenAssets)
    })
    if (ok) return
    await wait(150)
  }
  const err = await m.evaluate(() => { const p = getCurrentPages().pop(); return p && p.data && p.data.error })
  throw new Error('厨房未就绪' + (err ? '：' + err : ''))
}

// 截 WebGL 画布（3D 场景本身，不含 HUD）
async function shotScene(m, file) {
  const png = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    return p.canvas.toDataURL('image/png')
  })
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'))
  return file
}

// 截整页（含 HUD 与弹窗），用于验证 UI 元素
async function shotPage(m, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await m.screenshot({ path: file })
  return file
}

// 强制渲染一帧后再截场景
async function shotSceneFresh(m, file) {
  await m.evaluate(() => { const p = getCurrentPages().pop(); p.renderFrame && p.renderFrame() })
  await wait(120)
  return shotScene(m, file)
}

// 把页面推进到指定阶段（绕过玩家操作），用于快速取证
async function gotoPhase(m, phase, extra) {
  await m.evaluate((phase, extra) => {
    const p = getCurrentPages().pop()
    const stages = typeof p.buildStagesFor === 'function' ? p.buildStagesFor(phase) : undefined
    const patch = Object.assign({ phase }, extra || {})
    if (stages) patch.stages = stages
    p.advancePhase(patch, phase)
  }, phase, extra || null)
  await wait(400)
}

module.exports = { connect, enterKitchen, shotScene, shotSceneFresh, shotPage, gotoPhase, wait }
