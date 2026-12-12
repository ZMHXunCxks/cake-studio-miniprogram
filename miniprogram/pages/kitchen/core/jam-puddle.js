// 每笔一张带圆头的网格。沿中心线加密采样，横向厚度、色深和高光随刮痕变化。
const THREE = require('../libs/three.js')
const JAM_RADIUS=.027, JAM_BASE=.0014, JAM_SEED=11
function jamHeight(t){return JAM_BASE+.0038*(1-t*t)}
function createJamPuddle(){
  const mesh=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({
    vertexColors:true,transparent:true,opacity:.91,roughness:.29,metalness:0,depthWrite:false
  }))
  mesh.name='jam-puddle'
  mesh.renderOrder=4
  mesh.userData.path=[new THREE.Vector3()]
  spread(mesh)
  return mesh
}
function spread(mesh){
  const path=mesh.userData.path,n=path.length,verts=[],colors=[],indices=[]
  const tint=new THREE.Color(),c=new THREE.Vector3(),dir=new THREE.Vector3()
  let row=0
  function section(p,d,cap,dist){
    const width=JAM_RADIUS*(.87+.065*Math.sin(dist*94)+.04*Math.cos(dist*185))
    const scale=Math.sqrt(Math.max(0,1-cap*cap))
    for(let j=0;j<=10;j++){
      const u=j/5-1,t=Math.hypot(cap,u*scale)
      const x=dist+cap*width
      const h=Math.sin(x*163+u*12)+.45*Math.sin(x*335-u*17)
      const z=u*width*scale*(1+.058*h)
      verts.push(p.x+d.x*cap*width-d.z*z,p.y+jamHeight(t)+(.00055*h+.00045*Math.cos(11*u))*(1-t*t),p.z+d.z*cap*width+d.x*z)
      const gloss=(1-t)*Math.pow(Math.max(0,Math.sin(13*u+x*75)),12)
      tint.setRGB(.53+.24*t+.055*h+.27*gloss,.008+.035*t+.006*h+.105*gloss,.022+.018*t+.004*h+.067*gloss)
      colors.push(tint.r,tint.g,tint.b)
      const k=row*11+j
      if(row&&j)indices.push(k-12,k-11,k-1,k-1,k-11,k)
    }
    row++
  }
  let len=0
  for(let i=0;i<n;i++){
    const a=path[Math.max(i-1,0)],b=path[i],next=path[Math.min(n-1,i+1)]
    dir.subVectors(next,a);dir.y=0
    if(dir.lengthSq()<1e-10)dir.set(1,0,0)
    dir.normalize()
    if(!i)for(let j=-6;j<0;j++)section(b,dir,Math.sin(j*Math.PI/12),0)
    const l=a.distanceTo(b),steps=Math.max(1,Math.ceil(l/.006))
    for(let j=1;j<=steps;j++)section(c.lerpVectors(a,b,j/steps),dir,0,len+l*j/steps)
    len+=l
    if(i===n-1)for(let j=1;j<=6;j++)section(b,dir,Math.sin(j*Math.PI/12),len)
  }
  const g=mesh.geometry
  g.dispose()
  g.setIndex(indices)
  g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.deleteAttribute('normal')
  g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox()
}

module.exports = { spread, createJamPuddle, JAM_RADIUS, JAM_SEED, JAM_BASE, jamHeight }
