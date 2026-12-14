// 裱花袋净空保险：保证袋身（含花嘴）任何部分都不进入可见奶油面。
//
// 背景：N5 用户截图显示袋身下部与奶油面穿插。R11 与本轮取证在 pipe 阶段实测
// 袋身到顶面间隙 16.6~17.9mm、coatPipe 顶面花嘴尖端零间隙，均未复现截图姿态。
// 这里不依赖"已复现"，而是加一条与姿态无关的硬约束：沿表面法线方向，
// 袋身最低点必须高于表面 minGap，否则整体沿法线抬高。正常游玩时不会触发，
// 只在将要穿模时生效，因此不改变既有挤花观感与判定。
const THREE = require('../libs/three.js')

// 袋身轮廓：沿袋轴距离 s（米）→ 半径 r。与 scene-kitchen.js buildPipingBag 的 profile 一致。
const BAG_PROFILE = [
  [0, .004], [.02, .01], [.05, .022], [.085, .034], [.11, .036],
  [.135, .026], [.15, .011], [.158, .016], [.172, .03], [.182, .038]
]
// 花嘴：装在袋上后沿袋轴的区间（尖端在袋局部 x=-0.016，半径取星形齿最外廓）。
// 仅导出供测试校验几何一致性，**不参与净空保险**——花嘴尖端贴住奶油面是正常挤花状态，
// 用户反馈的穿模是袋身（布袋）插入奶油面。
const NOZZLE_PROFILE = [[-.016, .0058], [-.012, .0064], [-.004, .0072], [.004, .0075]]

const AXIS = new THREE.Vector3(1, 0, 0)
const tmpAxis = new THREE.Vector3()

/**
 * 袋身沿 normal 方向的最小投影，相对 bag 原点（袋嘴尖端所在点）。
 * 袋身是绕袋轴的旋转体：轴上 s 处半径 r 的圆环，沿 normal 的最小投影为
 * s*cos(轴与法线夹角) - r*sin(夹角)。
 */
function bagMinAlong(bag, normal) {
  tmpAxis.copy(AXIS).applyQuaternion(bag.quaternion)
  const cos = tmpAxis.dot(normal)
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos))
  let lowest = Infinity
  for (const [s, r] of BAG_PROFILE) {
    const v = s * cos - r * sin
    if (v < lowest) lowest = v
  }
  return lowest
}

/**
 * 若袋身会进入表面，则沿法线整体抬高到 minGap 净空。
 * @param bag      裱花袋 Group（原点即袋嘴尖端参考点）
 * @param point    表面上的涂抹点（世界坐标）
 * @param normal   表面外法线（单位向量）
 * @param minGap   最小净空（米）
 * @returns 实际抬高量（米），未触发为 0
 */
function liftBagAboveSurface(bag, point, normal, minGap = .004) {
  const clearance = bag.position.clone().sub(point).dot(normal) + bagMinAlong(bag, normal)
  if (clearance >= minGap) return 0
  const lift = minGap - clearance
  bag.position.addScaledVector(normal, lift)
  return lift
}

module.exports = { BAG_PROFILE, NOZZLE_PROFILE, bagMinAlong, liftBagAboveSurface }
