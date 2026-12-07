// 机位/视角可调的截图：node build/_look.cjs <yawDeg> <pitchDeg> <x> <y> <z> <fov> <out.png>
const path = require('path')
const automator = require(path.join(__dirname, 'node_modules', 'miniprogram-automator'))

const [yawDeg, pitchDeg, px, py, pz, fov] = process.argv.slice(2, 8).map(Number)
const out = path.join(__dirname, process.argv[8] || 'look.png')

;(async () => {
  const mp = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  try {
    const r = await mp.evaluate(function (yawDeg, pitchDeg, px, py, pz, fov) {
      const p = getCurrentPages().pop()
      const D = Math.PI / 180
      p.cameraMove = null
      p.workOrbit = null
      p.yaw = yawDeg * D
      p.pitch = pitchDeg * D
      if (p.camera) {
        p.camera.position.set(px, py, pz)
        p.camera.fov = fov
        p.camera.updateProjectionMatrix()
        p.camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ')
        p.camera.updateMatrixWorld()
      }
      return { yaw: Number(p.yaw.toFixed(2)), pos: [px, py, pz], fov }
    }, yawDeg, pitchDeg, px, py, pz, fov)
    console.log('camera', JSON.stringify(r))
    await new Promise(res => setTimeout(res, 800))
    await mp.screenshot({ path: out })
    console.log('shot', out)
  } catch (e) {
    console.log('FAIL', e && e.message)
    process.exitCode = 1
  } finally {
    await mp.disconnect()
  }
})()
