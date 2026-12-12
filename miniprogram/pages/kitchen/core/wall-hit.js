// 四墙射线求交：厨房挪画（decorWallPoint）与试摆挪画（trialWallPoint）共用。
// 只负责「手指点 → 墙面落点」，放置规则（占位、遮挡）由调用方各自判断。
const WALL_IDS = ['back', 'left', 'right', 'front']

/**
 * @param {object} THREE 页面已加载的 three.js 命名空间
 * @param {object} page  页面实例，需要 scene / camera / raycaster / walls / width / height
 * @param {{x:number,y:number}} t 画布内触点坐标
 * @returns {{point:{x:number,y:number,wallId:string}, wallId:string, center:object}|null}
 */
function wallPointFromTouch(THREE, page, t) {
  if (!page.walls?.length || !page.camera || !page.raycaster) return null
  page.scene.updateMatrixWorld(true)
  page.camera.updateMatrixWorld()
  page.raycaster.setFromCamera(new THREE.Vector2(t.x / page.width * 2 - 1, 1 - t.y / page.height * 2), page.camera)
  const hit = page.raycaster.intersectObjects(page.walls, false)[0]
  if (!hit) return null
  const wallId = WALL_IDS[page.walls.indexOf(hit.object)]
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(hit.object.matrixWorld)
  const dot = page.raycaster.ray.direction.dot(normal)
  if (dot >= -.0001) return null
  // 画芯在框原点前方 .017；按画芯平面求交，斜看时也让手指落点对准画心。
  const center = page.raycaster.ray.at(hit.distance + .043 / dot, new THREE.Vector3())
  const local = hit.object.worldToLocal(center.clone())
  return {
    point: { x: Number((local.x / 1.18).toFixed(4)), y: Number(center.y.toFixed(4)), wallId },
    wallId,
    center
  }
}

// 斜拖撞到窗沿时，保留仍可移动的轴。候选点仍须通过完整射线、占位和遮挡检查。
function slideAlongWall(page, t, frame, test) {
  const direct = test.call(page, t)
  if (direct || !frame) return direct
  const center = frame.localToWorld(frame.position.clone().set(0, 0, .017)).project(page.camera)
  if (center.z < -1 || center.z > 1) return null
  const x = (center.x + 1) * page.width / 2, y = (1 - center.y) * page.height / 2
  const dx = Math.abs(t.x - x), dy = Math.abs(t.y - y)
  const candidates = [{x, y:t.y}, {x:t.x, y}]
  if (dx > dy) candidates.reverse()
  for (const point of candidates) {
    if (Math.hypot(point.x-t.x,point.y-t.y) > 64 || Math.hypot(point.x-x,point.y-y) < 1) continue
    const hit = test.call(page, point)
    if (hit) return hit
  }
  return null
}

module.exports = { wallPointFromTouch, slideAlongWall }
