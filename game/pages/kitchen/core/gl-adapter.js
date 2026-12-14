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
  const useFrame = canvas && typeof canvas.requestAnimationFrame === 'function'
  let stopped = false, timer = null, frame = null, last = Date.now()

  function cancelFrame() {
    if (frame !== null && typeof canvas.cancelAnimationFrame === 'function') {
      try { canvas.cancelAnimationFrame(frame) } catch (error) {}
    }
    frame = null
  }

  // 同一代帧请求共用一个回调。恢复前台后，旧请求迟到也不能再开第二条循环。
  function newFrameHandler() {
    return function draw() {
      if (stopped || draw !== onFrame) return
      frame = null
      last = Date.now()
      callback()
      if (!stopped) frame = canvas.requestAnimationFrame(onFrame)
    }
  }
  let onFrame = newFrameHandler()

  // 正常帧只更新时间戳。备用定时器到点后检查，避免每一帧反复取消和创建。
  function checkFrame() {
    if (stopped) return
    const elapsed = Date.now() - last
    if (useFrame && elapsed >= 0 && elapsed < 36) {
      timer = setTimeout(checkFrame, 36 - elapsed)
      return
    }
    if (useFrame) {
      cancelFrame()
      onFrame = newFrameHandler()
      onFrame()
    } else {
      callback()
    }
    if (!stopped) timer = setTimeout(checkFrame, useFrame ? 36 : 16)
  }

  if (useFrame) frame = canvas.requestAnimationFrame(onFrame)
  timer = setTimeout(checkFrame, useFrame ? 36 : 16)
  return function stop() {
    stopped = true
    if (timer !== null) clearTimeout(timer)
    cancelFrame()
  }
}

module.exports = { patchGlobals, patchCanvas, patchGL, createLoop, disposeRenderer }
