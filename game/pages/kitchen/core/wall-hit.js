const { getApp } = require('../../../runtime/platform.js')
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
  if(t.x<0||t.y<0||t.x>page.width||t.y>page.height)return null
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

const {ART_LAYOUT,artTransform,canPlaceArt}=require('../../../core/decor-positions.js')
const wallTabs=['left','back','right','front']
function tabAt(p,t) {
  return t.y>=-44 && t.y<0 && t.x>=0 && t.x<p.width ? wallTabs[Math.floor(4*t.x/p.width)] : null
}
// 两页共享占位检查。画框的厚度也算入，墙体上的固定装饰按实际轮廓预留。
function legal(T,p,key,point,positions,center) {
  const {wallId:w,x,y}=point, u=x*1.18
  const owned=(getApp().globalData.save?.owned||[]).filter(k=>ART_LAYOUT[k])
  for(const frame of p.decorGroup?.children||[])if(ART_LAYOUT[frame.name]&&!owned.includes(frame.name))owned.push(frame.name)
  if(!canPlaceArt(key,x,y,positions,owned,w)) return false
  const f=ART_LAYOUT[key], a=f.width/2+.012,b=f.height/2+.012
  const overlaps=(l,r,d,h)=>u+a>l&&u-a<r&&y+b>d&&y-b<h
  if(w==='right'&&[-1.045,-.053,.916].some(c=>overlaps(c-.256,c+.256,1.81,2.66)))return false
  if(w==='left'&&(overlaps(-1.235,1.201,.46,.64)||overlaps(.59,1.08,.21,.89)||overlaps(-1.97,-1.36,.94,2.21)||overlaps(1.32,2.15,.54,2.06)))return false
  if(w==='back'&&overlaps(-.45,.45,2.25,2.51)&&
    (p.activeEnv||getApp().globalData.save?.envOn)?.bunting)return false
  if(w==='front'&&overlaps(-.055,.42,1.33,2.36))return false
  const pose=artTransform(key,{[key]:point})
  const side=w==='left'||w==='right'
  const half=new T.Vector3(side ? .042 : a,b,side?a:.042)
  const pos=new T.Vector3(...pose.position), box=new T.Box3(pos.clone().sub(half),pos.clone().add(half))
  let blocked=false
  p.scene.traverseVisible(o=>{
    if(blocked||!(o.userData.collisionBox||/^(cabinet|back-wall-shelf.*)$/.test(o.name)))return
    const obstacle=o.userData.collisionBox||new T.Box3().setFromObject(o)
    const ray=p.raycaster.ray
    const hit=center&&ray.intersectBox(obstacle,new T.Vector3())
    if(box.intersectsBox(obstacle)||(hit&&hit.distanceTo(ray.origin)<center.distanceTo(ray.origin)-.04))blocked=true
  })
  return !blocked
}

// 仅拖进明确标出的墙签才切换墙面。相机正对新墙，保持缩放倍率。
function across(T,p,key,w,positions,trial) {
  const prev=trial?p.artDragPoint:p.decorDragPoint
  if(prev?.wallId===w)return prev
  for(const y of [1.36,1.83,.86,2.3,.58])for(let i=0;i<=20;i++){
    const point={wallId:w,x:Math.ceil(i/2)*(i%2?-1:1)*.18,y}
    if(!legal(T,p,key,point,positions))continue
    const pose=artTransform(key,{[key]:point}),at=new T.Vector3(...pose.position)
    if(trial){
      p.orbitTarget=at
      p.wallYaw=p.yaw=pose.yaw
      p.elevation=0
      p.updateCamera(false)
    }else{
      p.cameraMove=p.workOrbit=null
      p.camera.position.copy(at).addScaledVector(new T.Vector3(...pose.normal),1.63)
      p.camera.lookAt(at)
      p.yaw=p.camera.rotation.y;p.pitch=p.camera.rotation.x
      p.camera.updateMatrixWorld()
    }
    return point
  }
  return null
}
// 老存档可能把画框放在本轮已立体化的墙饰上。仅在玩家重新拖动时就近让位。
function escapeOverlap(T,page,key,t,positions,saved) {
  if(!saved || t.x<0 || t.y<0 || t.x>page.width || t.y>page.height)return null
  const old=positions[key]
  if(!old)return null
  if(saved.invalid===undefined)saved.invalid=!legal(T,page,key,{wallId:'back',...old},positions)
  if(!saved.invalid)return null
  const hit=wallPointFromTouch(T,page,t)
  if(!hit||hit.wallId!==(old.wallId||'back'))return null
  const {x,y,wallId}=hit.point,frame=ART_LAYOUT[key]
  const candidates=[]
  for(const dx of [0,-.12,.12,-.3,.3,-.6,.6])for(const h of [y,2.08+frame.height/2,2.25+frame.height/2,.68,.55,1.42,1.75]){
    candidates.push({x:x+dx,y:h,wallId})
  }
  const dist=q=>(q.x-x)**2*1.3924+(q.y-y)**2
  return candidates.sort((a,b)=>dist(a)-dist(b)).find(q=>legal(T,page,key,q,positions))||null
}
module.exports = {wallPointFromTouch,slideAlongWall,tabAt,legal,across,escapeOverlap}
