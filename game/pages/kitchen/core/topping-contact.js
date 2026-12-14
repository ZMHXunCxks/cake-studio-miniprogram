const T = require('../libs/three.js')

// 只在落料时取样。坐标统一在蛋糕局部空间中，物体随转盘旋转不会改变支撑关系。
const undo = new WeakMap()
const soft = { strawberry:.16, mango:.12, blueberry:.14, banana:.13, kiwi:.1, peach:.16, pineapple:.1, pudding:.24, marshmallow:.22, cheese:.13, jam:.18, cranberry:.12 }
const radius = node => measure(node).r*Math.max(node.scale.x,node.scale.z)
const fruit = node => soft[node.userData.type] || 0

function meshList(root) {
  const parts = []
  root.traverseVisible(n=>{
    if(n.isMesh && n!==root.userData.contactShadow && !n.isInstancedMesh)parts.push(n)
  })
  return parts
}

function savePose(root) {
  return {root, scale:root.scale.clone(), y:root.position.y,
    geometry:root.isMesh?root.geometry:null, shadow:root.userData.contactShadow?.visible}
}
function restore(item) {
  moving.delete(item)
  const contacts=undo.get(item)
  if(!contacts)return
  for(const pose of contacts) {
    const n=pose.root
    n.position.y=pose.y
    n.scale.copy(pose.scale)
    if(pose.geometry)n.geometry=pose.geometry
    if(n.userData.contactShadow)n.userData.contactShadow.visible=pose.shadow
    n.updateMatrixWorld(true)
  }
  undo.delete(item)
}

function compress(base, amount, pressedGeometry) {
  const a=base.scale
  if(base.userData.isRosette) {
    const initial=base.userData.flowerScale||1
    if(amount>.32&&pressedGeometry)base.geometry=pressedGeometry()
    const spread=Math.min(1.24*initial,a.x*(1+.13*amount))
    a.set(spread,Math.max(initial*.46,a.y*(1-.31*amount)),spread)
  } else if(fruit(base)) {
    const before=a.y
    a.y=Math.max(.66,before*(1-fruit(base)*amount))
    const spread=Math.min(1.12,a.x*Math.sqrt(before/a.y))
    a.x=a.z=spread
    // 仅直接接触奶油的底层水果下陷。叠在其他物体上的水果不穿过下层。
    if(!undo.has(base))base.position.y-=Math.min(.0021,(before-a.y)*.012)
  }
  base.updateMatrixWorld(true)
}

// 点在已有顶饰的可见表面时，沿法线投回其下方的蛋糕面。
// 视角倾斜时，仍能在花心上加第二件，而不会落到它的后方。
function surfaceHit(group, ray, surfaces, fallback) {
  if(!group.children.length)return fallback
  const targets=[]
  for(const n of group.children){
    if(!n.visible)continue
    n.traverseVisible(mesh=>{
      if(mesh.isMesh&&mesh!==n.userData.contactShadow&&!mesh.isInstancedMesh)targets.push(mesh)
    })
  }
  const hit=ray.intersectObjects(targets,false)[0]
  if(!hit||fallback&&hit.distance>=fallback.distance)return fallback
  const origin=hit.point.clone()
  const dir=new T.Vector3(0,-1,0).transformDirection(group.matrixWorld)
  origin.addScaledVector(dir,-.01)
  return new T.Raycaster(origin,dir).intersectObjects(surfaces,false)[0]||fallback
}

function support(group,item,pressedGeometry) {
  const r=radius(item),p=item.position
  const nearby=[]
  for(const base of group.children){
    if(!base.visible||moving.has(base)||base.userData.type==='jam')continue
    const dist=Math.hypot(base.position.x-p.x,base.position.z-p.z)
    const span=radius(base)+r
    if(dist<span*1.12)nearby.push({base,dist,span})
  }
  group.add(item)
  if(!nearby.length)return
  group.updateWorldMatrix(true,true)
  const world=group.matrixWorld,local=world.clone().invert()
  const up=new T.Vector3(0,1,0).transformDirection(world)
  const down=up.clone().negate(),ray=new T.Raycaster()
  const hits=[]
  function height(meshes,x,z,fromBelow){
    ray.ray.origin.set(x,fromBelow?p.y-.35:p.y+1,z).applyMatrix4(world)
    ray.ray.direction.copy(fromBelow?up:down)
    hits.length=0
    ray.intersectObjects(meshes,false,hits)
    if(!hits.length)return null
    return hits[0].point.applyMatrix4(local).y
  }
  // 中心、内圈、外圈及相邻物体接触处分别取样，使用真实模型的上下表面。
  const body=meshList(item),points=[]
  function probe(x,z){
    const bottom=height(body,x,z,true)
    if(bottom!==null)points.push({x,z,bottom})
  }
  probe(p.x,p.z)
  for(const [n,f] of [[6,.33],[10,.7],[10,.94]]){
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n
      probe(p.x+Math.cos(a)*r*f,p.z+Math.sin(a)*r*f)
    }
  }
  for(const {base,dist} of nearby){
    if(dist<.0001)continue
    const f=Math.min(1,r*.93/dist)
    probe(p.x+(base.position.x-p.x)*f,p.z+(base.position.z-p.z)*f)
  }
  if(!points.length)return
  function separation(parts){
    let lift=-Infinity
    for(const {x,z,bottom} of points){
      const high=height(parts,x,z,false)
      if(high!==null)lift=Math.max(lift,high-bottom)
    }
    return lift
  }
  let highest=0
  for(const contact of nearby){
    contact.parts=meshList(contact.base)
    contact.lift=separation(contact.parts)
    highest=Math.max(highest,contact.lift)
  }
  if(highest<=0)return
  const changes=[]
  let lift=0
  for(const contact of nearby){
    const {base,dist,span}=contact
    if(contact.lift<=0)continue
    // 由最高的支撑物承重，不要每放一件就把整摞水果下面的花继续压扁。
    if(contact.lift>=highest-.004 && (base.userData.isRosette||fruit(base))){
      changes.push(savePose(base))
      compress(base,Math.max(.15,1-dist/span),pressedGeometry)
      contact.parts=meshList(base)
      contact.lift=separation(contact.parts)
    }
    const embed=base.userData.isRosette ? .0028 : fruit(base) ? .0013 : .0003
    lift=Math.max(lift,contact.lift-embed)
  }
  if(!lift){undo.set(item,changes);restore(item);return}
  p.y+=lift
  undo.set(item,changes)
  if(item.userData.contactShadow)item.userData.contactShadow.visible=false
  item.updateMatrixWorld(true)
}

// 碰撞使用蛋糕局部坐标。正在运动的材料预留终点，连点不抢同一空位。
const moving = new WeakMap()
const pending = new WeakMap()
const endOf = n => moving.get(n)?.end || n.position
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const circle = Math.PI*2
const footprint = new WeakMap()

// 量取旋转后模型的水平外接圆和高度。细碎的颗粒按一撮处理。
function measure(n) {
  if(footprint.has(n))return footprint.get(n)
  n.updateWorldMatrix(true,true)
  const inv=n.matrixWorld.clone().invert(),m=new T.Matrix4(),v=new T.Vector3()
  let r=0,h=0
  n.traverseVisible(child=>{
    if(!child.isMesh||child===n.userData.contactShadow)return
    const pos=child.geometry.attributes.position
    m.multiplyMatrices(inv,child.matrixWorld)
    if(child.isInstancedMesh){
      child.computeBoundingBox()
      const b=child.boundingBox.clone().applyMatrix4(m)
      r=Math.max(r,Math.hypot(Math.max(-b.min.x,b.max.x),Math.max(-b.min.z,b.max.z)))
      h=Math.max(h,b.max.y)
    }else for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i).applyMatrix4(m)
      r=Math.max(r,Math.hypot(v.x,v.z))
      h=Math.max(h,v.y)
    }
  })
  const dims={r:r||.014,h:h||.004}
  footprint.set(n,dims)
  return dims
}

function obstacles(group) {
  const list=[]
  for(const n of group.children){
    if(!n.visible&&!moving.has(n))continue
    const p=endOf(n)
    if(n.userData.type==='jam'){
      const mesh=n.children[0]
      for(const point of mesh.userData.path){
        const q=point.clone().multiplyScalar(mesh.scale.x).add(p)
        list.push({n,x:q.x,z:q.z,y:q.y+.0012+require('./jam-puddle.js').thickness(mesh,point),r:n.userData.radius})
      }
    }else list.push({n,x:p.x,z:p.z,y:p.y+measure(n).h*n.scale.y,r:radius(n)})
  }
  return list
}

// 将邻居的半径加上新材料半径，圆周可行弧的端点就在两圆交点处。
// 补测端点可找到窄缝，不因固定角度采样漏掉最后一个位置。
function landing(p,r,all,limit) {
  const near=all.filter(b=>distance(p,b)<b.r+r && b.n.userData.type!=='jam')
  if(!near.length)return {x:p.x,z:p.z}
  const base=near.sort((a,b)=>distance(a,p)-distance(b,p))[0]
  const span=base.r+r+.0006
  const candidates=all.filter(b=>b!==base&&distance(b,base)<span+r+b.r+.001&&b.n.userData.type!=='jam')
  let best=null,cost=Infinity
  const dir=distance(p,base)>.0001?Math.atan2(p.z-base.z,p.x-base.x):Math.atan2(base.z,base.x)
  function tryAngle(a){
    const x=base.x+Math.cos(a)*span,z=base.z+Math.sin(a)*span
    if(Math.hypot(x,z)>limit+.000001)return
    const d=Math.hypot(x-p.x,z-p.z)
    if(d>=cost-1e-7)return
    for(const b of candidates)if(Math.hypot(x-b.x,z-b.z)<b.r+r+.00015)return
    best={x,z};cost=d
  }
  for(let i=0;i<36;i++)tryAngle(dir+i*circle/36)
  for(const b of [...candidates,{x:0,z:0,r:limit-r-.0003}]){
    const d=distance(base,b),a=Math.atan2(b.z-base.z,b.x-base.x)
    if(d<1e-6)continue
    const c=(d*d+span*span-(b.r+r+.0003)**2)/(2*d*span)
    if(Math.abs(c)<=1){tryAngle(a+Math.acos(c));tryAngle(a-Math.acos(c))}
  }
  if(best)return best

  // 一圈没有空位，选择三个相邻支点之间的低处。拒绝孤立尖顶和边缘。
  const ring=candidates.filter(b=>distance(base,b)<span+b.r*.85&&!moving.has(b.n))
  const polar=b=>Math.atan2(b.z-base.z,b.x-base.x)
  ring.sort((a,b)=>polar(a)-polar(b))
  if(ring.length<3||moving.has(base.n))return null
  // 靠近边缘时蛋糕外的空间不能充当支撑物。
  if(ring.some((b,i)=>(polar(ring[(i+1)%ring.length])-polar(b)+circle)%circle>Math.PI*.86))return null
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length]
    if((polar(b)-polar(a)+circle)%circle>Math.PI*.83)continue
    if(Math.max(base.y,a.y,b.y)-Math.min(base.y,a.y,b.y)>.012)continue
    const q={x:(base.x+a.x+b.x)/3,z:(base.z+a.z+b.z)/3,stack:true}
    if(Math.hypot(q.x,q.z)>limit||[a,b,base].some(v=>distance(v,q)>v.r+r*.82))continue
    if(all.some(v=>v.y>Math.max(base.y,a.y,b.y)+.006&&distance(v,q)<v.r+r))continue
    const d=distance(q,p)
    if(d<cost){best=q;cost=d}
  }
  return best
}

function advance(group,now=Date.now()){
  const active=pending.get(group)
  if(!active)return
  for(const n of active){
    const m=moving.get(n)
    if(!m||n.parent!==group){active.delete(n);continue}
    const {start,end,from,fall,duration,axis,turn,rot,profile}=m
    n.visible=now>=start
    const t=Math.max(0,now-start)
    const f=Math.min(1,t/fall),u=Math.min(1,Math.max(0,(t-fall)/duration))
    // 自由落体，触碰后沿支撑轮廓减速。蓝莓按滚过的弧长转动，方块平滑滑动。
    // 每帧按实际经过时间取阻尼曲线，掉帧不会积累位移误差。
    const s=1-(1+6*u)*Math.exp(-6*u)+7*Math.exp(-6)*u*u
    const k=Math.min(1,s)*(profile.length-1),i=Math.floor(k)
    n.position.lerpVectors(from,end,s)
    n.position.y+=profile[i]+((profile[i+1]??profile[i])-profile[i])*(k-i)+m.drop*(1-f*f)
    if(turn)n.children[0].quaternion.setFromAxisAngle(axis,turn*s).multiply(rot)
    if(u>=1){
      n.position.copy(end)
      if(n.userData.contactShadow)n.userData.contactShadow.visible=m.shadow
      active.delete(n);moving.delete(n)
    }
  }
  if(!active.size)pending.delete(group)
}

function place(group,item,pressedGeometry,options={}){
  const p=item.position,from=p.clone(),r=radius(item),limit=(options.edge||.157)-r
  if(limit<=0)return false
  if(Math.hypot(p.x,p.z)>limit){
    const scale=limit/Math.hypot(p.x,p.z)
    p.x*=scale;p.z*=scale;from.copy(p)
  }
  if(item.userData.type==='jam'){require('./jam-puddle.js').attach(group,item);return true}
  const all=obstacles(group),q=landing(p,r,all,limit)
  if(!q)return false
  p.x=q.x;p.z=q.z
  if(options.surface){
    const surface=options.surface
    group.updateWorldMatrix(true,false)
    surface.updateWorldMatrix(true,false)
    const origin=group.localToWorld(new T.Vector3(p.x,.5,p.z))
    const dir=new T.Vector3(0,-1,0).transformDirection(group.matrixWorld)
    const hit=new T.Raycaster(origin,dir).intersectObject(surface,false)[0]
    if(!hit)return false
    p.y=group.worldToLocal(hit.point).y-(item.userData.freeAccent?0:.0012)
  }
  // 果酱按软薄层处理，不挡住相邻位置。
  for(const b of all)if(b.n.userData.type==='jam'&&distance(p,b)<b.r)p.y=Math.max(p.y,b.y-.001)
  if(q.stack){
    if(all.some(b=>moving.has(b.n)&&distance(p,b)<r+b.r))return false
    const y=p.y
    support(group,item,pressedGeometry)
    if(p.y<=y+.0001){restore(item);group.remove(item);return false}
  }else group.add(item)
  item.userData.restY=p.y
  if(options.sample)return true
  const end=p.clone(),travel=distance(end,from),drop=options.layer?.065:.035
  const profile=[],v=new T.Vector3()
  for(let i=0;i<=20;i++){
    v.lerpVectors(from,end,i/20)
    let lift=0
    for(const b of all){
      const d=distance(b,v),span=r+b.r
      if(d>=span)continue
      const part=Math.sqrt(Math.max(0,1-(d/span)**2))
      const shape=b.n.userData.type==='blueberry'?part:Math.min(1,part*1.65)
      lift=Math.max(lift,(b.y-end.y)*shape)
    }
    profile.push(i===20?0:lift)
  }
  const roll=item.userData.type==='blueberry'&&travel>.001
  const axis=new T.Vector3(end.z-from.z,0,from.x-end.x).normalize()
  const now=Date.now(),shadow=item.userData.contactShadow?.visible
  let start=now
  for(const other of pending.get(group)||[]){
    const m=moving.get(other)
    if(m&&distance(m.from,from)<r+radius(other))start=Math.max(start,m.start+m.fall+45)
  }
  item.visible=start<=now
  if(shadow)item.userData.contactShadow.visible=false
  moving.set(item,{start,end,from,drop,profile,shadow,axis,rot:roll&&item.children[0].quaternion.clone(),
    turn:roll?travel/r:0,fall:Math.sqrt(2*drop/3)*1000,duration:travel>.001?Math.min(420,210+travel*3300):80})
  if(!pending.has(group))pending.set(group,new Set())
  pending.get(group).add(item)
  advance(group,now)
  return true
}

module.exports={place,restore,surfaceHit,advance,obstacles,radius}
