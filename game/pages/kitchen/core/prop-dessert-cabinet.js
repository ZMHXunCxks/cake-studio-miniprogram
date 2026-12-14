const { wx } = require('../../../runtime/platform.js')
const { mergeGeometries } = require('../libs/gltf-geometry-utils.js')
const { loadCanvasImage } = require('./canvas-image.js')
const { BREAD_CABINET_SPEC, _cabinetFactory } = require('./prop-bread-cabinet.js')
const { plain, addMesh, addMerged, shelfAnchor, frameMaterial, foodMaterial, contactMaterial, addGlow } = _cabinetFactory

const DESSERT_CABINET_SPEC = Object.freeze({
  wallX:2.6, width:.80, depth:.30, height:.62, bottomY:1.02, centerZ:.95,
  shelfThickness:.018, corniceHeight:.02, plateHeight:.0028
})

const DESSERT_TEXTURES={
  kind:'dessert',closed:true,
  canvas(){return wx.createOffscreenCanvas({type:'2d',width:512,height:256})},
  files:[['atlas','mat-dessert-r8.jpg',true],['normal','mat-dessert-r8-normal.jpg',false],
    ['surface','mat-dessert-r8-surface.png',false]],warning:'甜品柜材质加载失败'
}

function loadDessertCabinetMaterials(page, THREE) {
  return _cabinetFactory.loadMaterials(page,THREE,DESSERT_TEXTURES,loadCanvasImage)
}

const DESSERT_TILES=Object.freeze({
  strawberryCake:[0,13,5,118,124],chocolateCake:[1,12,10,120,125],
  choux:[2,10,13,117,121],macaron:[3,5,15,120,119],
  pudding:[4,11,20,119,113],cupcake:[5,14,6,113,120],
  tart:[6,6,16,121,116],matchaCake:[7,12,6,117,119]
})

function dessertUV(THREE,g,type) {
  g.computeBoundingBox();g.normalizeNormals()
  const b=g.boundingBox,s=b.getSize(new THREE.Vector3()),t=DESSERT_TILES[type]
  const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv
  const cake=type==='strawberryCake'||type==='matchaCake'||type==='chocolateCake'
  for(let i=0;i<p.count;i++) {
    const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i)),top=ny>=nx&&ny>=nz
    const u=top?(p.getX(i)-b.min.x)/s.x:nx>nz?(p.getZ(i)-b.min.z)/s.z:(p.getX(i)-b.min.x)/s.x
    let v=top?(b.max.z-p.getZ(i))/s.z:(b.max.y-p.getY(i))/s.y
    if(cake)v=top?v*.42:.34+v*.66
    else if(type==='pudding')v=top?v*.30:.24+v*.76
    else if(type==='tart')v=top?v*.72:.55+v*.45
    const a=.03+Math.max(0,Math.min(1,u))*.94,c=.03+Math.max(0,Math.min(1,v))*.94
    uv.setXY(i,(t[0]%4+(t[1]+a*(t[3]-t[1]))/128)/4,
      (Math.floor(t[0]/4)+(t[2]+c*(t[4]-t[2]))/128)/2)
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(p.count*3).fill(1),3))
  g.userData.atlasTile=t[0]
  return g
}

function wedge(THREE,w,h,d) {
  const shape=new THREE.Shape()
  shape.moveTo(-w/2,-d/2);shape.lineTo(w/2,-d/2);shape.lineTo(0,d/2);shape.closePath()
  const g=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false,steps:1})
  g.rotateX(-Math.PI/2);g.translate(0,-h/2,0)
  return g
}

function dessertPrototypes(THREE) {
  const strawberryCake=wedge(THREE,.108,.078,.10)
  const chocolateCake=new THREE.BoxGeometry(.10,.074,.087)
  const choux=new THREE.SphereGeometry(.046,10,6);choux.scale(1,.94,1)
  const macarons=[]
  for(const [x,y,z] of [[-.030,0,.003],[.030,0,.003],[0,.050,-.002]]) {
    const g=new THREE.CylinderGeometry(.029,.029,.022,10)
    g.rotateX(Math.PI/2);g.translate(x,y,z);macarons.push(plain(g))
  }
  const macaron=mergeGeometries(macarons);macarons.forEach(g=>g.dispose())
  const pudding=new THREE.CylinderGeometry(.034,.045,.070,12)
  const cupcake=new THREE.LatheGeometry([new THREE.Vector2(0,-.040),new THREE.Vector2(.026,-.040),
    new THREE.Vector2(.034,-.005),new THREE.Vector2(.041,.012),new THREE.Vector2(.033,.044),
    new THREE.Vector2(.018,.068),new THREE.Vector2(0,.082)],10)
  const tart=new THREE.LatheGeometry([new THREE.Vector2(0,-.030),new THREE.Vector2(.043,-.030),
    new THREE.Vector2(.050,-.020),new THREE.Vector2(.048,.009),new THREE.Vector2(.043,.017),
    new THREE.Vector2(.025,.030),new THREE.Vector2(0,.035)],12)
  const matchaCake=wedge(THREE,.108,.078,.10)
  const out={strawberryCake,chocolateCake,choux,macaron,pudding,cupcake,tart,matchaCake}
  Object.entries(out).forEach(([type,g])=>dessertUV(THREE,g,type))
  return out
}

function addDesserts(THREE,cab,resources,shelves) {
  const s=DESSERT_CABINET_SPEC,prototypes=dessertPrototypes(THREE),parts=[],shadows=[],records=[],rows=[]
  const innerWidth=(BREAD_CABINET_SPEC.width-2*BREAD_CABINET_SPEC.sideThickness)*s.width/BREAD_CABINET_SPEC.width
  const layout=[['strawberryCake','tart','matchaCake'],['choux','cupcake','strawberryCake'],
    ['chocolateCake','pudding','macaron']]
  const used=Object.fromEntries(Object.keys(prototypes).map(k=>[k,0]))
  for(let row=0;row<3;row++) {
    const supportY=shelves[row].position.y
    const items=layout[row].map((type,slot)=>{
      const index=used[type]++,g=prototypes[type].clone(),yaw=[-7,8,-4][(row+slot)%3]*Math.PI/180
      g.rotateY(yaw);g.computeBoundingBox()
      const box=g.boundingBox.clone(),width=box.max.x-box.min.x+.012,depth=box.max.z-box.min.z+.012
      return{type,index,slot,g,box,width,depth,yaw}
    })
    const sum=items.reduce((v,a)=>v+a.width,0),span=Math.max(innerWidth*.65,sum+.012*(items.length-1))
    if(span>innerWidth*.80)throw new Error('甜品摆放超过柜内可用宽度')
    const gap=(span-sum)/(items.length-1)
    let cursor=-span/2
    for(const a of items) {
      const x=cursor+a.width/2,z=.004+[-.010,.008,-.002][a.slot]
      const y=supportY+.0005+s.plateHeight-a.box.min.y
      a.g.translate(x-(a.box.min.x+a.box.max.x)/2,y,z-(a.box.min.z+a.box.max.z)/2)
      const placed=a.box.clone().translate(new THREE.Vector3(x-(a.box.min.x+a.box.max.x)/2,y,z-(a.box.min.z+a.box.max.z)/2))
      parts.push(plain(a.g))
      const plateShape=a.type.endsWith('Cake')?'rectangle':'ellipse'
      const plate=plateShape==='rectangle'?new THREE.BoxGeometry(a.width,s.plateHeight,a.depth):
        new THREE.CylinderGeometry(1,1,s.plateHeight,12)
      if(plateShape==='ellipse')plate.scale(a.width/2,1,a.depth/2)
      const uv=plate.attributes.uv
      for(let i=0;i<uv.count;i++)uv.setXY(i,.0888671875,.240234375)
      plate.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(plate.attributes.position.count*3).fill(1),3))
      plate.translate(x,supportY+.0005+s.plateHeight/2,z)
      parts.push(plain(plate))
      const shadow=new THREE.PlaneGeometry(a.width*1.06,a.depth*.94)
      shadow.rotateX(-Math.PI/2);shadow.translate(x,supportY+.0003,z);shadows.push(plain(shadow))
      records.push({type:a.type,index:a.index,shelf:row,atlasTile:DESSERT_TILES[a.type][0],
        min:placed.min.toArray(),max:placed.max.toArray(),supportY,plateBottomY:supportY+.0005,
        plateMin:[x-a.width/2,supportY+.0005,z-a.depth/2],
        plateMax:[x+a.width/2,supportY+.0005+s.plateHeight,z+a.depth/2],
        yawDegrees:a.yaw*180/Math.PI,plateShape,macaronCount:a.type==='macaron'?3:1})
      cursor+=a.width+gap
    }
    rows.push({shelf:row,count:items.length,occupiedSpan:span,occupancy:span/innerWidth,gap})
  }
  Object.values(prototypes).forEach(g=>g.dispose())
  addMerged(THREE,cab,parts,foodMaterial(THREE,'dessert_surface',resources.atlas,resources.normal,resources.surface,true),'DC_desserts_and_plates')
  addMerged(THREE,cab,shadows,contactMaterial(THREE,'dessert_contact_shadow'),'DC_contact')
  addGlow(THREE,cab,s,innerWidth,shelves,BREAD_CABINET_SPEC.backThickness,'DC_glow','dessert_glow')
  cab.userData.desserts=records;cab.userData.shelfOccupancy=rows
}

function createDessertCabinet(THREE,resources,referenceCabinet) {
  if(!resources)return null
  const reference=referenceCabinet.getObjectByName('BC_cabinet_frame')||referenceCabinet.getObjectByName('BC_cabinet_gray')
  if(!reference)return null
  const s=DESSERT_CABINET_SPEC,cab=new THREE.Group()
  cab.name='dessert-cabinet';cab.position.set(s.wallX-s.depth/2,s.bottomY+s.height/2,s.centerZ)
  cab.rotation.y=-Math.PI/2;cab.userData.interactive=false
  const geometry=reference.geometry.clone();geometry.scale(s.width/BREAD_CABINET_SPEC.width,1,1)
  // 保持米制木纹密度，避免缩窄柜体时横向拉伸。
  const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv
  for(let i=0;i<p.count;i++) {
    const nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i))
    if(ny>=nx&&ny>=nz)uv.setXY(i,p.getX(i),p.getZ(i))
    else if(nx>=nz)uv.setXY(i,p.getY(i),p.getZ(i))
    else uv.setXY(i,p.getX(i),p.getY(i))
  }
  addMesh(THREE,cab,geometry,frameMaterial(THREE,resources.woodMap),'DC_cabinet_frame')
  const shelves=[]
  for(let i=0;i<3;i++) {
    shelves.push(shelfAnchor(THREE,cab,'dessert-cabinet-shelf-'+i,
      -s.height/2+s.shelfThickness+i*(s.height-s.shelfThickness-s.corniceHeight)/3))
  }
  addDesserts(THREE,cab,resources,shelves)
  cab.updateMatrixWorld(true)
  cab.userData.collisionBox=new THREE.Box3().setFromObject(cab)
  return cab
}

module.exports={createDessertCabinet,loadDessertCabinetMaterials,DESSERT_CABINET_SPEC}
