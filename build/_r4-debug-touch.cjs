// 调试：真实触摸是否到达 onTouchStart，诊断条为何只有松手行
const path = require('path')
const { connect, enterKitchen, wait } = require('./_r2-evidence-lib.cjs')

;(async () => {
  const m = await connect()
  try {
    await enterKitchen(m)
    await wait(600)
    await m.evaluate(() => {
      const p = getCurrentPages().pop()
      p._starts = 0
      p._moves = 0
      p._ends = 0
      const s = p.onTouchStart.bind(p), mv = p.onTouchMove.bind(p), e = p.onTouchEnd.bind(p)
      p.onTouchStart = (ev) => { p._starts++; return s(ev) }
      p.onTouchMove = (ev) => { p._moves++; return mv(ev) }
      p.onTouchEnd = (ev) => { p._ends++; return e(ev) }
    })
    const page = await m.currentPage()
    const canvas = await page.$('#glcanvas')
    const rect = await canvas.offset()
    const x = (rect.left || 0) + 150, y = (rect.top || 0) + 200
    await canvas.touchstart({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] })
    await wait(200)
    for (let i = 1; i <= 5; i++) {
      await canvas.touchmove({ touches: [{ clientX: x + i * 4, clientY: y + i * 3 }], changedTouches: [{ clientX: x + i * 4, clientY: y + i * 3 }] })
      await wait(60)
    }
    await canvas.touchend({ touches: [], changedTouches: [{ clientX: x + 20, clientY: y + 15 }] })
    await wait(500)
    const r = await m.evaluate(() => {
      const p = getCurrentPages().pop()
      return { starts: p._starts, moves: p._moves, ends: p._ends, line: p.data.debugLine, phase: p.data.phase }
    })
    console.log(JSON.stringify(r, null, 1))
    console.log('DONE')
  } catch (e) {
    console.log('ERR', e.message)
  }
  await m.disconnect()
})()
