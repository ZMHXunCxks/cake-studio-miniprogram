// 第三轮 R6 探查：烤箱内部结构 + 暗/亮两态特写
const path = require('path')
const { connect, enterKitchen, shotScene, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r3-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true) })
    await wait(600)
    const dump = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const rows = []
      p.oven.group.updateMatrixWorld(true)
      p.oven.group.traverse(o => {
        if (!o.isMesh) return
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        rows.push({
          name: o.name || '(unnamed)',
          type: o.type,
          visible: o.visible,
          transparent: mats[0] && mats[0].transparent,
          opacity: mats[0] ? +(+mats[0].opacity).toFixed(3) : null,
          matType: mats.map(x => x && x.type),
          color: mats.map(x => x && x.color ? x.color.getHexString() : null),
          map: mats.map(x => x && x.map ? 'yes' : 'no'),
          toneMapped: mats.map(x => x && x.toneMapped),
          renderOrder: o.renderOrder,
          pos: o.position.toArray().map(v => +v.toFixed(3)),
          scale: o.scale.toArray().map(v => +v.toFixed(3))
        })
      })
      return rows
    })
    console.log('烤箱网格：')
    dump.forEach(r => console.log(JSON.stringify(r)))

    // 把相机对准烤箱玻璃门
    const aim = async () => {
      await m.evaluate(() => {
        const p = getCurrentPages().pop()
        const V = p.camera.position.constructor
        const wp = p.oven.group.getWorldPosition(new V())
        p.cameraPhase = p.data.phase
        p.cameraMove = null
        p.frameWork(false)
        p.camera.position.set(wp.x - 0.10, wp.y + 0.32, wp.z + 0.62)
        p.camera.lookAt(new V(wp.x, wp.y + 0.12, wp.z + 0.10))
        p.yaw = p.camera.rotation.y
        p.pitch = p.camera.rotation.x
        p.camera.updateMatrixWorld(true)
      })
      await wait(250)
    }
    await aim()
    await shotScene(m, path.join(out, 'oven-dark.png'))
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p.oven.glowMat.color.setHex(0xffb45e)
      p.oven.lampMat.color.setHex(0xffa02a)
    })
    await wait(200)
    await shotScene(m, path.join(out, 'oven-lit-current.png'))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
