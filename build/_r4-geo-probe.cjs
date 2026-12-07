// 第四轮排查（只读）：量烤箱门/烤架/碗/模具/转盘的世界坐标与包围盒，供技术文档写准确数值
const path = require('path')
const fs = require('fs')
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')
const out = path.join(__dirname, 'r4-20261207')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await wait(800)
    const geo = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      const V = p.camera.position.constructor
      const THREE_Box3 = p.scene.children.length ? null : null
      const box = (obj) => {
        obj.updateWorldMatrix(true, true)
        let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
        obj.traverse(o => {
          if (!o.isMesh || !o.geometry) return
          const pos = o.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            const v = new V(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld)
            min = [Math.min(min[0], v.x), Math.min(min[1], v.y), Math.min(min[2], v.z)]
            max = [Math.max(max[0], v.x), Math.max(max[1], v.y), Math.max(max[2], v.z)]
          }
        })
        return { min: min.map(v => +v.toFixed(4)), max: max.map(v => +v.toFixed(4)) }
      }
      const names = ['oven_shell', 'oven_cavity', 'oven_door_glass', 'oven_handle', 'oven_handle_mount',
        'oven_handle_mount001', 'oven_rack', 'oven_rack001', 'oven_inner_glow', 'oven_feet']
      const oven = {}
      names.forEach(n => {
        const o = p.oven.group.getObjectByName(n)
        if (o) oven[n] = box(o)
      })
      // 烤箱组自身坐标系下的包围盒（烤箱绕 Y 轴转了 -0.25 弧度，世界 AABB 会失真）
      const group = p.oven.group
      group.updateWorldMatrix(true, true)
      const inv = group.matrixWorld.clone().invert()
      const localBox = (obj) => {
        let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
        obj.traverse(o => {
          if (!o.isMesh || !o.geometry) return
          const pos = o.geometry.attributes.position
          for (let i = 0; i < pos.count; i++) {
            const v = new V(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld).applyMatrix4(inv)
            min = [Math.min(min[0], v.x), Math.min(min[1], v.y), Math.min(min[2], v.z)]
            max = [Math.max(max[0], v.x), Math.max(max[1], v.y), Math.max(max[2], v.z)]
          }
        })
        return { min: min.map(v => +v.toFixed(4)), max: max.map(v => +v.toFixed(4)) }
      }
      const ovenLocal = {}
      names.forEach(n => {
        const o = group.getObjectByName(n)
        if (o) ovenLocal[n] = localBox(o)
      })
      const gw = group.getWorldPosition(new V())
      return {
        ovenGroup: {
          world: gw.toArray().map(v => +v.toFixed(4)),
          rotation: [group.rotation.x, group.rotation.y, group.rotation.z].map(v => +v.toFixed(4)),
          scale: group.scale.toArray().map(v => +v.toFixed(4)),
          parent: group.parent && group.parent.name
        },
        ovenParts: oven,
        ovenLocal,
        cake: { world: p.cake.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)), box: box(p.cake) },
        pan: { visible: p.pan.visible, box: box(p.pan) },
        turntable: { world: p.turntable.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)) },
        bowlA: { world: p.bowlA.group.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)), box: box(p.bowlA.group) },
        bowlB: { world: p.bowlB.group.getWorldPosition(new V()).toArray().map(v => +v.toFixed(4)) },
        camera: {
          pos: p.camera.position.toArray().map(v => +v.toFixed(4)),
          fov: p.camera.fov,
          aspect: +p.camera.aspect.toFixed(4)
        },
        size: { width: p.width, height: p.height }
      }
    })
    console.log(JSON.stringify(geo, null, 1))
    fs.mkdirSync(out, { recursive: true })
    fs.writeFileSync(path.join(out, 'geo.json'), JSON.stringify(geo, null, 1))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
