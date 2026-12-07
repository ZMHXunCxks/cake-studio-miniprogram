// 第三轮验证（真实流程）：真实烘烤 → 出炉冷却 → 切两刀，全程用游戏自己的机位
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')
const log = {}

async function settle(m) {
  for (let i = 0; i < 60; i++) {
    const busy = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      if (p.data.transitionTitle) { p.finishPhaseTransition && p.finishPhaseTransition(true); return true }
      return false
    })
    if (!busy) break
    await wait(200)
  }
  await wait(300)
}

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'bake', stages: p.buildStagesFor('bake') }, '烤胚')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.startBaking() })
    const t0 = Date.now()
    const oven = []
    // 全程用游戏自己的机位，不改相机
    for (const [ms, tag] of [[150, '000'], [1300, '025'], [2600, '050'], [3900, '075'], [4850, '100']]) {
      const remain = t0 + ms - Date.now()
      if (remain > 0) await wait(remain)
      const info = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const x = p._ovenExtras
        return {
          progress: p.data.bakeProgress,
          glow: p.oven.glowMat.color.getHexString(),
          glass: x && x.glassMat ? +x.glassMat.opacity.toFixed(3) : null,
          halo: x ? +x.halo.material.opacity.toFixed(3) : null,
          pool: x ? +x.pool.material.opacity.toFixed(3) : null
        }
      })
      await shotScene(m, path.join(out, `bake-view-${tag}.png`))
      oven.push(Object.assign({ ms, tag }, info))
      console.log('烘烤', tag, JSON.stringify(info))
    }
    log.oven = oven
    // 等出炉 + 冷却动画播完（灯光应从亮渐变回暗）
    await wait(3200)
    const cooled = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const x = p._ovenExtras
      return {
        phase: p.data.phase, cakeVisible: p.cake.visible, panVisible: p.pan.visible,
        glow: p.oven.glowMat.color.getHexString(),
        halo: x ? +x.halo.material.opacity.toFixed(3) : null,
        pool: x ? +x.pool.material.opacity.toFixed(3) : null,
        error: p.lastRenderError || null
      }
    })
    console.log('出炉冷却后', JSON.stringify(cooled))
    log.cooled = cooled
    await shotScene(m, path.join(out, 'bake-after-cool.png'))

    // 真实状态下的切片
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.advancePhase({ phase: 'slice', sliceCount: 0, stages: p.buildStagesFor('slice') }, '组装')
    })
    await settle(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); return p.initAssembly() })
    await wait(800)
    const cuts = []
    for (let n = 1; n <= 2; n++) {
      await m.evaluate(() => { getCurrentPages().pop().onSliceTap() })
      for (let i = 0; i < 60; i++) {
        const ok = await m.evaluate(() => !!getCurrentPages().pop().cutMotion)
        if (ok) break
        await wait(150)
      }
      await wait(2600)
      await shotScene(m, path.join(out, `real-cut${n}-mid.png`))
      await wait(1400)
      const st = await m.evaluate(() => {
        const p = getCurrentPages().pop()
        return {
          renderPaused: p.data.renderPaused, error: p.lastRenderError || null,
          cutting: p.data.cutting, sliceCount: p.data.sliceCount, phase: p.data.phase,
          cakeVisible: p.cake.visible,
          visible: { sponge: p.sponge.visible, remainder: p.remainder.visible, slices: p.slices.map(s => s.visible) }
        }
      })
      cuts.push(Object.assign({ cut: n }, st))
      console.log('切片', n, JSON.stringify(st))
      await shotScene(m, path.join(out, `real-cut${n}-done.png`))
      await settle(m)
    }
    log.cuts = cuts
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  require('fs').writeFileSync(path.join(out, 'log2.json'), JSON.stringify(log, null, 1))
  await m.disconnect()
})()
