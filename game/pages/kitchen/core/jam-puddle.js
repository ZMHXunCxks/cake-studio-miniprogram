// 同一笔共享一张高度网格。按实际路径长度取样，避免慢滑时反复加厚。
const THREE=require('../libs/three.js')
const JAM_RADIUS=.027, STEP=.00165, STRIDE=1024
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const grids=new WeakMap()
let pulpMap
// 共享小型线性色彩贴图。果肉和细籽沉在糖浆内，不为每粒果籽增加一次绘制。
function pulp(){
  if(pulpMap)return pulpMap
  const n=192, pixels=new Uint8Array(n*n*4)
  let seed=579
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(x+n*y)*4,a=Math.sin(.21*x-.13*y+Math.sin(.19*y)),b=Math.sin(.49*y+.11*x+a)
    pixels[i]=213+21*a+9*b+10*rand()
    pixels[i+1]=9+3*a+3*b
    pixels[i+2]=67+7*a+9*b
    pixels[i+3]=255
  }
  for(let k=0;k<112;k++){
    const pip=k>=32,x0=rand()*n,y0=rand()*n,angle=rand()*Math.PI
    const c=Math.cos(angle),s=Math.sin(angle),r=pip?1.85+rand():7+rand()*9
    const h=r*(pip?.45:.5+.4*rand()),d=Math.ceil(1.2*r)
    const color=pip?[255,241,95]:k%3?[255,45,84]:[96,10,43]
    for(let y=-d;y<=d;y++)for(let x=-d;x<=d;x++){
      const u=(c*x-s*y)/r,v=(s*x+c*y)/h
      const t=Math.hypot(u,v)+(pip?0:.09*Math.sin(6*v+5*u)+.055*Math.sin(11*u))
      const mix=smooth((1-t)/(pip?.35:.45))*(pip?.92:.73+.17*Math.cos(15*v))
      if(!mix)continue
      const i=4*((Math.floor(x0+x+n)%n)+n*(Math.floor(y0+y+n)%n))
      for(let j=0;j<3;j++)pixels[i+j]+=mix*(color[j]-pixels[i+j])
    }
  }
  pulpMap=new THREE.DataTexture(pixels,n,n)
  pulpMap.wrapS=pulpMap.wrapT=THREE.RepeatWrapping
  pulpMap.magFilter=THREE.LinearFilter
  pulpMap.minFilter=THREE.LinearMipmapLinearFilter
  pulpMap.generateMipmaps=true
  pulpMap.needsUpdate=true
  return pulpMap
}
function createJamPuddle(){
  const map=pulp()
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,transparent:true,
    map,bumpMap:map,bumpScale:.000065,metalness:0,roughness:.19,alphaTest:.045,depthWrite:true})
  const mesh=new THREE.Mesh(new THREE.BufferGeometry(),mat)
  mesh.name='jam-puddle'
  mesh.renderOrder=4
  mesh.userData.path=[new THREE.Vector3()]
  spread(mesh)
  return mesh
}
function makeGrid(mesh){
  const origin=mesh.parent?.position||new THREE.Vector3(),scale=mesh.scale.x
  const grid={cells:new Map(),length:0,processed:0,scale,x:origin.x/scale,z:origin.z/scale,capacity:0,below:[]}
  const group=mesh.parent?.parent
  if(group)for(const item of group.children){
    if(item===mesh.parent||item.userData.type!=='jam')continue
    const prev=grids.get(item.children[0])
    if(prev)grid.below.push(prev)
  }
  grids.set(mesh,grid)
  return grid
}
function sample(grid,x,z){
  const i=Math.round((x-grid.x)/STEP),j=Math.round((z-grid.z)/STEP)
  return grid.cells.get(i+STRIDE*j)?.depth||0
}
function thickness(mesh,p){
  const g=grids.get(mesh)
  return g?sample(g,g.x+p.x,g.z+p.z)*g.scale:0
}
// 沿线段投影。用距离场合并相邻笔触，在折返、重叠处保留少量堆积。
function deposit(g,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),pieces=Math.max(1,Math.ceil(len/.022))
  for(let part=0;part<pieces;part++){
    const ax=a.x+dx*part/pieces,az=a.z+dz*part/pieces
    const vx=dx/pieces,vz=dz/pieces,ll=vx*vx+vz*vz
    const pad=JAM_RADIUS+STEP
    const i0=Math.floor((Math.min(ax,ax+vx)-pad)/STEP),i1=Math.ceil((Math.max(ax,ax+vx)+pad)/STEP)
    const j0=Math.floor((Math.min(az,az+vz)-pad)/STEP),j1=Math.ceil((Math.max(az,az+vz)+pad)/STEP)
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const x=i*STEP,z=j*STEP,ux=x-ax,uz=z-az
      const f=ll?clamp((ux*vx+uz*vz)/ll):0
      const r=Math.hypot(ux-f*vx,uz-f*vz)
      if(r>pad)continue
      const key=i+STRIDE*j
      let v=g.cells.get(key)
      if(!v){
        const X=g.x+x,Z=g.z+z
        const wave=Math.sin(180*X+85*Z+Math.sin(149*Z))+Math.sin(207*Z-118*X)
        const lump=Math.max(0,Math.cos(X*435+Z*189+wave)*Math.cos(Z*359-X*233+wave*.63))
        let previous=0
        for(const old of g.below)previous=Math.max(previous,sample(old,X,Z))
        v={id:g.cells.size,i,j,x,z,wave,lump,previous,peak:0,depth:0,last:-1,extra:0}
        g.cells.set(key,v)
      }
      const along=g.length+(part+f)*len/pieces
      const radius=JAM_RADIUS*(.875+.037*v.wave+.048*Math.cos(along*101)+.045*Math.sin(along*175))
      const coverage=clamp(1-r/radius)
      if(!coverage)continue
      if(v.last>=0&&along-v.last>.052)v.extra=Math.min(.0024,v.extra+.0014*coverage)
      v.last=along
      v.peak=Math.max(v.peak,coverage)
      const w=smooth(v.peak*4.8)
      const layer=w*(.00165+.00255*smooth(v.peak)+v.lump*v.lump*.00138+.00019*v.wave)
      const depth=Math.min(.0082,Math.max(layer,v.previous)+w*(v.extra+.35*Math.min(layer,v.previous)))
      const offset=g.scale<.9?0:(Math.hypot(g.x,g.z)-Math.hypot(g.x+x,g.z+z))*.010/.157
      v.depth=depth
      v.y=offset+.00018+depth
      v.alpha=w*(.81+.182*clamp(depth/.0034))
    }
  }
  g.length+=len
}
function spread(mesh){
  const path=mesh.userData.path,geo=mesh.geometry
  let g=grids.get(mesh)
  if(!g||g.processed>path.length)g=makeGrid(mesh)
  for(;g.processed<path.length;g.processed++)deposit(g,path[Math.max(0,g.processed-1)],path[g.processed])
  // 只在容量翻倍时更换显存缓冲，普通移动不销毁几何体。
  if(g.cells.size>g.capacity){
    g.capacity=2**Math.ceil(Math.log2(g.cells.size))
    geo.dispose()
    for(const [name,size] of [['position',3],['color',4],['normal',3],['uv',2]]){
      geo.setAttribute(name,new THREE.BufferAttribute(new Float32Array(g.capacity*size),size).setUsage(THREE.DynamicDrawUsage))
    }
    geo.setIndex(new THREE.BufferAttribute(new (g.capacity>65536?Uint32Array:Uint16Array)(g.capacity*6),1).setUsage(THREE.DynamicDrawUsage))
  }
  const {position,color,normal,uv}=geo.attributes,index=geo.index.array
  let count=0
  for(const [key,v] of g.cells){
    const n=v.id,y=v.y||0
    position.setXYZ(n,v.x,y,v.z)
    uv.setXY(n,(g.x+v.x)/.086,(g.z+v.z)/.086)
    const rich=clamp(v.depth/.006)
    color.setXYZW(n,.79-rich*.61,.38-rich*.19,.086-rich*.061,v.alpha||0)
    const left=g.cells.get(key-1),up=g.cells.get(key-STRIDE)
    const sx=((left?.y??y)-(g.cells.get(key+1)?.y??y))/(STEP*2)
    const sz=((up?.y??y)-(g.cells.get(key+STRIDE)?.y??y))/(STEP*2)
    const m=1/Math.hypot(sx,1,sz)
    normal.setXYZ(n,sx*m,m,sz*m)
    const corner=g.cells.get(key-STRIDE-1)
    if(!left||!up||!corner||!(left.alpha||up.alpha||corner.alpha||v.alpha))continue
    index[count++]=corner.id;index[count++]=left.id;index[count++]=up.id
    index[count++]=up.id;index[count++]=left.id;index[count++]=n
  }
  geo.setDrawRange(0,count)
  for(const a of [position,color,normal,uv,geo.index])a.needsUpdate=true
  geo.computeBoundingBox();geo.computeBoundingSphere()
}
function attach(group,item){
  const mesh=item.children[0]
  group.add(item)
  item.userData.restY=item.position.y
  makeGrid(mesh)
  spread(mesh)
}
module.exports={createJamPuddle,spread,attach,thickness,JAM_RADIUS}
