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

module.exports = { wallPointFromTouch }
