// 触摸点（相对画布左上角）→ 标准化设备坐标 NDC（-1 ~ 1）
// 抽成纯函数便于验证：画布尺寸变化时映射仍然正确
function toNDC(x, y, width, height) {
  if (!(width > 0) || !(height > 0)) return { x: 0, y: 0 }
  return {
    x: (x / width) * 2 - 1,
    y: -(y / height) * 2 + 1
  }
}

module.exports = { toNDC }
