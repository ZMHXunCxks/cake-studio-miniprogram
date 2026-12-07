// R4 桌角楔形取证：node build/r4-investigate.cjs
// 只读取场景与截图，不改源码、不写存档（仅 reLaunch 进厨房）。
// 产出：build/r4-raycast.json、build/r4-investigation-report.json、build/r4-*.png
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = n => path.join(__dirname, 'r4-' + n)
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

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const report = { stage: 'R4-investigation', startedAt: new Date().toISOString(), exceptions: [] }
  try {
    m.on('exception', e => report.exceptions.push(e))
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => {
      const p = getCurrentPages().pop()
      return p.data.ready && p.scene && p.raycaster && p.webglRenderer
    }, 'kitchen ready')
    report.device = await m.systemInfo()

    // 桌板与光斑的当前世界包围盒（不猜，直接量）。
    report.geometry = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const box = name => {
        const o = p.scene.getObjectByName(name)
        if (!o) return null
        o.updateMatrixWorld(true)
        const V3 = p.camera.position.constructor
        const min = new V3(Infinity, Infinity, Infinity), max = new V3(-Infinity, -Infinity, -Infinity)
        o.traverse(c => {
          if (!c.geometry || !c.geometry.attributes.position) return
          const pos = c.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            const v = new V3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(c.matrixWorld)
            min.min(v); max.max(v)
          }
        })
        return { min: min.toArray(), max: max.toArray() }
      }
      return {
        oak_worktop: box('oak_worktop'),
        'sun-on-counter': box('sun-on-counter'),
        'counter-front-roundover': box('counter-front-roundover'),
        camera: { position: p.camera.position.toArray(), fov: p.camera.fov },
        canvas: [p.width, p.height]
      }
    })

    // 三个机位：默认、左前角近景、右前角近景（同一高度与距离，镜像）。
    const poses = {
      default: null,
      left: { position: [-0.75, 1.22, 1.05], target: [-1.16, 0.89, 0.47] },
      right: { position: [0.75, 1.22, 1.05], target: [1.16, 0.89, 0.47] }
    }

    async function render(pose) {
      return m.evaluate(pose => {
        const p = getCurrentPages().pop()
        if (pose) {
          p.camera.position.fromArray(pose.position)
          p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
        } else {
          p.camera.position.fromArray(window.__r4Default.position)
          p.camera.quaternion.fromArray(window.__r4Default.quaternion)
        }
        p.camera.updateMatrixWorld(true)
        p.scene.updateMatrixWorld(true)
        p.contactShadows?.update()
        p.webglRenderer.render(p.scene, p.camera)
        return p.canvas.toDataURL('image/png')
      }, pose)
    }

    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      window.__r4Default = { position: p.camera.position.toArray(), quaternion: p.camera.quaternion.toArray() }
    })

    async function shot(name, pose) {
      const png = await render(pose)
      fs.writeFileSync(out(name + '.png'), Buffer.from(png.split(',')[1], 'base64'))
      return 'build/r4-' + name + '.png'
    }

    report.shots = {
      default: await shot('default', poses.default),
      left: await shot('corner-left', poses.left),
      right: await shot('corner-right', poses.right)
    }

    // 近景机位下做屏幕网格射线扫描，按「命中点是否越过桌板边界」分类。
    async function scan(pose, hiddenNames) {
      return m.evaluate(({ pose, hiddenNames }) => {
        const p = getCurrentPages().pop()
        p.camera.position.fromArray(pose.position)
        p.camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
        p.camera.updateMatrixWorld(true)
        p.scene.updateMatrixWorld(true)
        const V3 = p.camera.position.constructor
        const visible = o => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true }
        const worktop = p.scene.getObjectByName('oak_worktop')
        const wt = { minX: -1.2, maxX: 1.2, minZ: -0.68, maxZ: 0.52 }
        const stats = { rays: 0, noHit: 0, onTable: {}, offTable: {} }
        const offSamples = []
        for (let iy = -12; iy <= 12; iy++) {
          for (let ix = -12; ix <= 12; ix++) {
            const ndcX = ix / 13, ndcY = iy / 13
            const far = new V3(ndcX, ndcY, 0.5).unproject(p.camera)
            const origin = p.camera.position.clone()
            const dir = far.sub(origin).normalize()
            p.raycaster.set(origin, dir)
            p.raycaster.far = 20
            const hits = p.raycaster.intersectObjects(p.scene.children, true)
              .filter(h => h.object && visible(h.object) && h.object.type === 'Mesh')
            stats.rays++
            if (!hits.length) { stats.noHit++; continue }
            const top = hits[0]
            const name = top.object.name || '(unnamed)'
            const pt = top.point
            const inside = pt.x >= wt.minX - 1e-4 && pt.x <= wt.maxX + 1e-4 && pt.z >= wt.minZ - 1e-4 && pt.z <= wt.maxZ + 1e-4
            const bucket = inside ? stats.onTable : stats.offTable
            bucket[name] = (bucket[name] || 0) + 1
            if (!inside && offSamples.length < 60) {
              offSamples.push({
                ndc: [+ndcX.toFixed(3), +ndcY.toFixed(3)],
                mesh: name,
                point: [+pt.x.toFixed(4), +pt.y.toFixed(4), +pt.z.toFixed(4)],
                overX: +(Math.max(wt.minX - pt.x, pt.x - wt.maxX, 0)).toFixed(4),
                overZ: +(Math.max(wt.minZ - pt.z, pt.z - wt.maxZ, 0)).toFixed(4),
                material: top.object.material && top.object.material.type,
                transparent: !!(top.object.material && top.object.material.transparent)
              })
            }
          }
        }
        return { stats, offSamples, hidden: hiddenNames }
      }, { pose, hiddenNames })
    }

    report.scans = {}
    report.scans.baseline = await scan(poses.left, [])

    // 隐藏对照实验：逐一隐藏嫌疑对象，同姿态重新扫描 + 截图。
    const suspects = ['sun-on-counter', 'counter-front-roundover']
    for (const name of suspects) {
      await m.evaluate(name => {
        const p = getCurrentPages().pop()
        const o = p.scene.getObjectByName(name)
        if (o) o.visible = false
      }, name)
      const key = 'without-' + name
      report.scans[key] = await scan(poses.left, [name])
      report.shots[key] = await shot('diagnostic-' + key, poses.left)
      await m.evaluate(name => {
        const p = getCurrentPages().pop()
        const o = p.scene.getObjectByName(name)
        if (o) o.visible = true
      }, name)
    }

    // 恢复验证：隐藏对象必须全部复原。
    report.restored = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return ['sun-on-counter', 'counter-front-roundover'].map(n => {
        const o = p.scene.getObjectByName(n)
        return { name: n, exists: !!o, visible: o ? o.visible : null }
      })
    })

    write('raycast.json', { method: '近景机位屏幕网格 25×25 射线；按命中点是否越过桌板 x±1.2 / z[-0.68,0.52] 分类', poses, geometry: report.geometry, scans: report.scans })
  } catch (e) {
    report.error = { message: e.message, stack: e.stack }
    console.error(e.stack)
    process.exitCode = 1
  } finally {
    report.finishedAt = new Date().toISOString()
    write('investigation-report.json', report)
    await m.disconnect()
    console.log(JSON.stringify({
      error: report.error,
      offTable: report.scans && report.scans.baseline ? report.scans.baseline.stats.offTable : null,
      onTable: report.scans && report.scans.baseline ? report.scans.baseline.stats.onTable : null,
      exceptions: report.exceptions.length
    }))
  }
})()
