// three.js 是为浏览器写的，小程序没有 window/document。
// 这里只补齐 three 真正会用到的那几个接口，不模拟整个 DOM。
let patched = false

function patchGlobals() {
  if (patched) return
  patched = true

  if (typeof performance === 'undefined' || !performance.now) {
    const g = typeof globalThis !== 'undefined' ? globalThis : {}
    g.performance = { now: () => Date.now() }
  }

  if (typeof self === 'undefined') {
    const g = typeof globalThis !== 'undefined' ? globalThis : {}
    g.self = g
  }
}

// 小程序 canvas 节点没有 style / addEventListener，three 初始化时会调用
function patchCanvas(canvas) {
  if (!canvas.style) canvas.style = {}
  if (!canvas.addEventListener) canvas.addEventListener = function () {}
  if (!canvas.removeEventListener) canvas.removeEventListener = function () {}
  if (!canvas.getAttribute) canvas.getAttribute = function () { return null }
  if (!canvas.setAttribute) canvas.setAttribute = function () {}
  return canvas
}

function patchGL(gl) {
  if (gl && !gl.getContextAttributes) {
    gl.getContextAttributes = function () {
      return { alpha: false, antialias: true, depth: true, stencil: false }
    }
  }
  return gl
}

function disposeRenderer(renderer) {
  if (!renderer || typeof renderer.dispose !== 'function') return
  try {
    renderer.dispose()
  } catch (error) {
    // Three.js r158 在释放完 GPU 资源后，还会停止从未启用的浏览器动画循环。
    // 小程序没有该浏览器上下文；页面自己的 canvas 循环已由 onHide 停止。
    if (!/cancelAnimationFrame/.test(error.message || '')) throw error
  }
}

// 优先用 canvas 自带的 RAF（与渲染同步），没有才退回定时器
function createLoop(canvas, callback) {
  let stopped = false
  let timer = null
  let frame = null

  const tick = () => {
    if (stopped) return
    if (timer !== null) clearTimeout(timer)
    if (frame !== null && canvas && typeof canvas.cancelAnimationFrame === 'function') {
      try { canvas.cancelAnimationFrame(frame) } catch (error) {}
    }
    timer = frame = null
    callback()
    schedule()
  }

  const schedule = () => {
    if (stopped) return
    if (canvas && typeof canvas.requestAnimationFrame === 'function') {
      frame = canvas.requestAnimationFrame(tick)
      // 开发者工具或恢复前台时 RAF 可能暂时不回调，保底帧防止场景一直黑屏。
      timer = setTimeout(tick, 120)
    } else {
      timer = setTimeout(tick, 16)
    }
  }

  schedule()

  return function stop() {
    stopped = true
    if (timer) clearTimeout(timer)
    if (frame !== null && canvas && typeof canvas.cancelAnimationFrame === 'function') {
      try { canvas.cancelAnimationFrame(frame) } catch (error) {}
    }
  }
}

module.exports = { patchGlobals, patchCanvas, patchGL, createLoop, disposeRenderer }
