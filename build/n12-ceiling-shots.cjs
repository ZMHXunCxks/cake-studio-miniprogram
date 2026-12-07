// N12 天花板候选方案出图：只在页面内存里临时改材质/尺寸，**不改任何源码**，跑完恢复原值并自检。
// 用法：node build/n12-ceiling-shots.cjs [方案key...]   不带参数则跑全部
const fs = require('fs'), path = require('path')
const automator = require('./node_modules/miniprogram-automator')
const out = path.join(__dirname, 'n12-20261207')
if (!fs.existsSync(out)) fs.mkdirSync(out, { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))

async function until(m, fn, label, ms = 30000) {
  const start = Date.now()
  while (Date.now() - start < ms) { if (await m.evaluate(fn)) return; await wait(120) }
  throw Error('Timeout: ' + label)
}
async function shot(m, name) {
  const png = await m.evaluate(() => {
    const p = getCurrentPages().pop()
    p.contactShadows?.update()
    p.webglRenderer.render(p.scene, p.camera)
    return p.canvas.toDataURL('image/png')
  })
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(png.split(',')[1], 'base64'))
}

// 房间常量（与 bakery-room.js 一致）
const ROOM = { width: 5.2, depth: 4.6, height: 2.85, back: -1.5, front: 3.1, middle: 0.8 }

// 方案字段：
//   ceilingRGB  顶面线性乘色（乘在 mat-wood 贴图上，现状是偏蓝的高倍乘色）
//   seamFactor  板缝亮度相对顶面的比例；seamWidth 板缝宽（米）；boardCount 木板条数
//   beamRGB     梁的线性乘色（不填则用 beamColor 十六进制）；beamW/beamH 梁截面
//   corniceRGB  檐口线性乘色；cornice 檐口截面边长
const PLANS = [
  {
    key: 'current', label: '现状（定稿，不动）',
    ceilingRGB: [4.66, 8.35, 19.32], seamFactor: 0.65, seamWidth: 0.004, boardCount: 20,
    beamColor: 0xd8c1aa, beamW: 0.22, beamH: 0.075,
    corniceColor: 0xd8c1aa, cornice: 0.05
  },
  {
    key: 'A', label: '方案 A · 顶面压暗 + 板缝可见（梁檐不动）',
    ceilingRGB: [3.35, 6.0, 13.9], seamFactor: 0.45, seamWidth: 0.009, boardCount: 20,
    beamColor: 0xd8c1aa, beamW: 0.22, beamH: 0.075,
    corniceColor: 0xd8c1aa, cornice: 0.05
  },
  {
    key: 'B', label: '方案 B · 梁檐提亮到中间色 + 板缝可见（顶面不动）',
    ceilingRGB: [4.66, 8.35, 19.32], seamFactor: 0.5, seamWidth: 0.008, boardCount: 20,
    beamRGB: [1.24, 0.95, 0.72], beamW: 0.22, beamH: 0.075,
    corniceRGB: [1.24, 0.95, 0.72], cornice: 0.05
  },
  {
    key: 'C', label: '方案 C · 顶面略压暗 + 梁檐中间色 + 梁加高 + 檐口加粗 + 板缝',
    ceilingRGB: [3.73, 6.68, 15.46], seamFactor: 0.45, seamWidth: 0.009, boardCount: 20,
    beamRGB: [1.15, 0.88, 0.67], beamW: 0.22, beamH: 0.09,
    corniceRGB: [1.15, 0.88, 0.67], cornice: 0.07
  }
]

const only = process.argv.slice(2)
const plans = only.length ? PLANS.filter(p => only.includes(p.key)) : PLANS

;(async () => {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9420' })
  const log = []
  try {
    await m.reLaunch('/pages/kitchen/kitchen')
    await until(m, () => { const p = getCurrentPages().pop(); return p.data.ready && p.kitchenAssets }, 'ready')
    await m.evaluate(() => { const p = getCurrentPages().pop(); p.onRestart(); p.finishPhaseTransition(true); p.frameWork(false) })
    await wait(600)

    await m.evaluate((ROOM) => {
      const p = getCurrentPages().pop()
      const find = name => { let hit = null; p.scene.traverse(o => { if (o.name === name) hit = o }); return hit }
      const n = p._n12 = {
        ceiling: find('ceiling'),
        beams: [0, 1, 2].map(i => find('ceiling-beam-' + i)),
        cornices: [0, 1, 2, 3].map(i => find('ceiling-cornice-' + i)),
        seams: find('ceiling-board-seams')
      }
      const seamData = n.seams.userData || {}
      n.saved = {
        ceilingColor: n.ceiling.material.color.toArray(),
        seamColor: n.seams.material.color.toArray(),
        seamWidth: seamData.seamWidth || 0.004,
        boardCount: seamData.boardWidth ? Math.round(ROOM.width / seamData.boardWidth) : 20,
        beamColor: n.beams[0].material.color.toArray(),
        beamW: n.beams[0].geometry.parameters.width,
        beamH: n.beams[0].geometry.parameters.height,
        beamY: n.beams[0].position.y,
        corniceColor: n.cornices[0].material.color.toArray(),
        corniceW: n.cornices.map(c => c.geometry.parameters.width),
        corniceH: n.cornices[0].geometry.parameters.height,
        corniceD: n.cornices.map(c => c.geometry.parameters.depth),
        cornicePos: n.cornices.map(c => c.position.toArray())
      }
      const setColor = (material, plan, hexKey, rgbKey) => {
        if (plan[rgbKey]) material.color.setRGB(plan[rgbKey][0], plan[rgbKey][1], plan[rgbKey][2])
        else material.color.setHex(plan[hexKey])
      }
      n.rebuildSeams = (seamWidth, boardCount) => {
        const { width, height, back, front } = ROOM
        const boardWidth = width / boardCount
        const pos = [], idx = []
        for (let i = 1; i < boardCount; i++) {
          const x = -width / 2 + i * boardWidth, base = pos.length / 3
          pos.push(x - seamWidth / 2, height - 0.001, back, x + seamWidth / 2, height - 0.001, back,
            x - seamWidth / 2, height - 0.001, front, x + seamWidth / 2, height - 0.001, front)
          idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
        }
        const geo = new n.seams.geometry.constructor()
        const Attr = n.seams.geometry.attributes.position.constructor
        geo.setAttribute('position', new Attr(new Float32Array(pos), 3))
        geo.setIndex(idx)
        geo.computeVertexNormals()
        n.seams.geometry.dispose()
        n.seams.geometry = geo
        n.seams.userData = { boardWidth, seamWidth }
      }
      n.apply = (plan) => {
        n.ceiling.material.color.setRGB(plan.ceilingRGB[0], plan.ceilingRGB[1], plan.ceilingRGB[2])
        n.rebuildSeams(plan.seamWidth, plan.boardCount)
        n.seams.material.color.copy(n.ceiling.material.color).multiplyScalar(plan.seamFactor)
        n.beams.forEach(beam => {
          setColor(beam.material, plan, 'beamColor', 'beamRGB')
          const depth = beam.geometry.parameters.depth
          beam.geometry.dispose()
          beam.geometry = new beam.geometry.constructor(plan.beamW, plan.beamH, depth)
          beam.position.y = 2.775 + plan.beamH / 2
        })
        n.cornices.forEach((trim, i) => {
          setColor(trim.material, plan, 'corniceColor', 'corniceRGB')
          const params = trim.geometry.parameters
          const long = Math.max(params.width, params.depth)
          const alongX = params.width >= params.depth
          trim.geometry.dispose()
          trim.geometry = alongX
            ? new trim.geometry.constructor(long, plan.cornice, plan.cornice)
            : new trim.geometry.constructor(plan.cornice, plan.cornice, long)
          // 短边决定贴墙位置：前/后檐口贴 z 墙，左右檐口贴 x 墙
          if (alongX) {
            const z = i === 0 ? ROOM.back + plan.cornice / 2 : ROOM.front - plan.cornice / 2
            trim.position.set(0, ROOM.height - plan.cornice / 2, z)
          } else {
            const x = i === 2 ? -ROOM.width / 2 + plan.cornice / 2 : ROOM.width / 2 - plan.cornice / 2
            trim.position.set(x, ROOM.height - plan.cornice / 2, ROOM.middle)
          }
        })
      }
      n.setCamera = (mode) => {
        const V = p.camera.position.constructor
        // 渲染循环每帧用 yaw/pitch 重写相机朝向，必须同步这两个值，否则手动机位会被覆盖
        p.cameraPhase = p.data.phase
        p.cameraMove = null
        if (mode === 'default') { p.frameWork(false); return }
        if (mode === 'lookup') {
          p.camera.position.set(0.4, 1.25, 1.15)
          p.camera.lookAt(new V(-0.2, 2.75, -0.6))
        } else if (mode === 'corner') {
          p.camera.position.set(-1.6, 1.2, 2.0)
          p.camera.lookAt(new V(0.9, 2.8, -0.9))
        }
        p.yaw = p.camera.rotation.y
        p.pitch = p.camera.rotation.x
        p.camera.updateMatrixWorld(true)
      }
    }, ROOM)

    for (const plan of plans) {
      await m.evaluate(plan => getCurrentPages().pop()._n12.apply(plan), plan)
      for (const mode of ['default', 'lookup', 'corner']) {
        await m.evaluate(mode => getCurrentPages().pop()._n12.setCamera(mode), mode)
        await wait(320)
        await shot(m, `${plan.key}-${mode}`)
      }
      log.push(plan.key + ' done')
    }

    // 恢复原值并自检
    const check = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const n = p._n12, s = n.saved
      n.ceiling.material.color.fromArray(s.ceilingColor)
      n.rebuildSeams(s.seamWidth, s.boardCount)
      n.seams.material.color.fromArray(s.seamColor)
      n.beams.forEach(beam => {
        beam.material.color.fromArray(s.beamColor)
        beam.geometry.dispose()
        beam.geometry = new beam.geometry.constructor(s.beamW, s.beamH, beam.geometry.parameters.depth)
        beam.position.y = s.beamY
      })
      n.cornices.forEach((trim, i) => {
        trim.material.color.fromArray(s.corniceColor)
        trim.geometry.dispose()
        trim.geometry = new trim.geometry.constructor(s.corniceW[i], s.corniceH, s.corniceD[i])
        trim.position.fromArray(s.cornicePos[i])
      })
      p.frameWork(false)
      const near = (a, b) => Math.abs(a - b) < 1e-6
      const sameColor = (a, b) => a.every((v, i) => near(v, b[i]))
      return {
        ceilingOK: sameColor(s.ceilingColor, n.ceiling.material.color.toArray()),
        seamColorOK: sameColor(s.seamColor, n.seams.material.color.toArray()),
        seamGeoOK: near(n.seams.userData.seamWidth, s.seamWidth) && Math.round(5.2 / n.seams.userData.boardWidth) === s.boardCount,
        beamColorOK: sameColor(s.beamColor, n.beams[0].material.color.toArray()),
        beamGeoOK: n.beams.every(b => near(b.geometry.parameters.width, s.beamW) && near(b.geometry.parameters.height, s.beamH) && near(b.position.y, s.beamY)),
        corniceOK: n.cornices.every((c, i) => sameColor(s.corniceColor, c.material.color.toArray()) && near(c.geometry.parameters.height, s.corniceH) && near(c.geometry.parameters.width, s.corniceW[i]) && near(c.geometry.parameters.depth, s.corniceD[i]))
      }
    })
    await wait(400)
    await shot(m, 'restored-check')
    console.log('RESTORE', JSON.stringify(check))
    fs.writeFileSync(path.join(out, 'plans.json'), JSON.stringify(plans, null, 2))
    console.log(log.join(' | '))
  } catch (e) {
    console.log('ERROR', e.message)
  } finally {
    await m.disconnect()
  }
})()
