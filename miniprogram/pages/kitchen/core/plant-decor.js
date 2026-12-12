const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

// 右墙香草盆和门边帆布袋原来都画在墙图上。沿原轮廓做浅浮雕，
// 每面墙合并为一次绘制，材质使用现有灯光，不替换墙图或改动墙面网格。
function hangingDecor(scene) {
  const models = [], tau = Math.PI * 2
  const { sin, cos, pow } = Math
  let positions = [], colors = [], indices = []
  const color = new THREE.Color()
  function surface(cols, rows, tint, sample) {
    const base = positions.length / 3
    color.setHex(tint)
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [x, y, z, light = 1] = sample(i / cols, j / rows)
      positions.push(x, y, z)
      colors.push(color.r * light, color.g * light, color.b * light)
      if (i && j) {
        const d = base + j * (cols + 1) + i
        indices.push(d-cols-2, d-cols-1, d, d-cols-2, d, d-1)
      }
    }
  }
  function finish(name, yaw, x, z, roughness) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const model = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness
    }))
    model.name = name
    model.rotation.y = yaw
    model.position.set(x, 0, z)
    scene.add(model)
    models.push(model)
    positions = []; colors = []; indices = []
  }
  function cord(x, y, u, v, depth, width, tint) {
    const a = Math.atan2(v-y, u-x)
    surface(3, 1, tint, (s,t) => {
      const w = (s-.5) * width
      return [x+(u-x)*t+sin(a)*w, y+(v-y)*t-cos(a)*w, depth+sin(s*Math.PI)*width*.25]
    })
  }
  // 中脉隆起、叶尖回弯。同一曲面分别用于薄荷叶、针叶和花瓣。
  function leaf(x, y, z, angle, len, width, tint) {
    surface(2, 4, tint, (s,t) => {
      const w = (s*2-1) * width * pow(Math.max(0,sin(t*Math.PI)),.67)
      return [x+sin(angle)*len*t+cos(angle)*w, y+cos(angle)*len*t-sin(angle)*w,
        z + .012*t + width*(.28*sin(t*Math.PI)-.18*Math.abs(s*2-1)), .72+.36*t]
    })
  }
  const centers = [-.245,.747,1.716]
  centers.forEach((cx,k) => {
    for (const sign of [-1,1]) cord(cx,2.64,cx+.125*sign,2.06,.009,.008,0x865631)
    // 烧陶盆壁、翻边、两条釉线。
    const rings = [[1.831,.095],[1.846,.107],[2.003,.133],[2.008,.145],[2.061,.147],[2.071,.139]]
    for (let i=1; i<rings.length; i++) {
      const [a,r] = rings[i-1], [b,q] = rings[i]
      surface(20, 1, i===5?0xf3b273:i===3?0x97482e:0xd97948, (s,t) => {
        const radius = r + (q-r)*t
        return [cx-cos(s*Math.PI)*radius,a+(b-a)*t,.008+sin(s*Math.PI)*radius*.54,.74+.25*t]
      })
    }
    for (const y of [1.887,1.906]) surface(20,1,0xf6c98d,(s,t) =>
      [cx-cos(s*Math.PI)*(.114+(y-1.887)*.16),y+t*.005,.012+sin(s*Math.PI)*(.065+(y-1.887)*.1)])
    const stems = k===1 ? 9 : 7
    for (let i=0; i<stems; i++) {
      const f = i/(stems-1)-.5
      const x = cx+f*.33, h = 2.435-.15*Math.abs(f)+.025*sin(4*i)
      const foot = cx+f*.175
      cord(foot,2.057,x,h,.044,.006,0x597033)
      const pairs = k===1?10:4
      for (let j=0; j<pairs; j++) for (const side of [-1,1]) {
        const t=(j+.23)/pairs, u=foot+(x-foot)*t, v=2.079+(h-2.079)*t
        const a = side*((k===0?1.67:k===1?.55:1.13)-.55*t+.26*sin(i+j*3))
        const tint = [0x567530,0x91aa42,0x719335,0x456d39][(i*3+j+(side+1)/2)%4]
        leaf(u,v,.052+.003*i+.003*j,a,k===1?.061:k===0?.102:.058,k===1?.005:k===0?.036:.015,tint)
      }
    }
  })
  for (const [dx,y,r] of [[-.184,2.32,.049],[-.09,2.38,.056],[.01,2.335,.05],[.129,2.405,.045],[.181,2.29,.052],[-.077,2.24,.055],[.064,2.236,.061],[.145,2.153,.037]]) {
    const x = centers[2]+dx
    for (let i=0;i<13;i++) leaf(x,y,.113+.002*(i%2),tau*i/13,r,.010,0xfff6d5)
    surface(12,3,0xffac28,(s,t)=>[x+cos(s*tau)*r*.33*t,y+sin(s*tau)*r*.33*t,.14-.012*t*t])
  }
  finish('herb-pots', -Math.PI/2, 2.6, 0, .77)

  // 双层提手挂在原铜钩处，帆布从两个受力点向底角展开。
  const cx = .177
  for (const side of [-1,1]) for (const back of [0,1]) {
    const top = cx+side*.018, bottom = cx+side*(.132-back*.047)
    cord(bottom,1.83,top,2.335,.017+back*.015,.033,back?0xe1bf93:0xb18860)
    cord(bottom+side*.011,1.84,top+side*.011,2.33,.043,.0025,0xf5dcb1)
  }
  const canvas = (s,t) => {
    const u=s*2-1
    const w=.225-.066*t+.017*sin(3*t)
    const dip=.046*(1-u*u)+.009*sin(u*7+t)
    const fold=.009*cos(15*u+2*t)+.005*cos(23*u-4*t)+.007*sin(8*u-6*t)
    return [cx+u*w+.012*sin(5*t),1.397+.501*t-dip,.008+(.083+fold)*pow(Math.max(0,1-u*u),.48),.88+.1*t+fold*3]
  }
  surface(48,22,0xe1bd92,canvas)
  for (const t of [.055,.936,.987]) surface(48,1,0xf7dfbc,(s,v)=>{
    const [x,y,z]=canvas(s,t+.008*v)
    return [x,y,z+.002]
  })
  // 棉带加固片与一小束刺绣麦穗。
  for (const side of [-1,1]) {
    surface(4,4,0xcca477,(u,v)=>{
      const [x,y,z]=canvas(.5+.31*side+(u-.5)*.105,.846+.153*v)
      return [x,y,z+.003]
    })
    const dx=side*.046
    cord(cx,1.48,cx+dx,1.69,.117,.004,0x82613a)
    for(let j=0;j<5;j++) leaf(cx+dx*(.56+j*.094),1.598+j*.019,.117,side*.22+(j%2?.85:-.85),.031,.008,0xab7335)
  }
  finish('canvas-tote', Math.PI, 0, 3.1, .96)
  // 窗墙。沿原图轮廓放样，两处各合并为一次绘制。坐标按正视取样图换算。
  function cloth(x, y, width, length, lean, fall, z, depth, gathered) {
    const point = (u,t,offset=0) => {
      const wave = sin(15*u+1.3*t)+.44*sin(27*u-2*t)+.19*cos(41*u+3*t)
      const stretch = gathered ? .065+.935*pow(t,.78) : .76+.24*t
      const a = x + width*(u-.5)*stretch + lean*t + 2*wave*t
      const b = y + (length+fall*(u-.5))*t + 3*cos(12*u)*t + (gathered ? 0 : 4*sin(u*19)*(1-t))
      const shade = .81+.25*wave+.045*sin(41*u+16*t)+.05*cos(77*u)-.12*cos(6*t+u)
      return [a,b,z+depth*(.55+.34*wave+.08*sin(t*8))+offset,shade]
    }
    surface(22,12,0xffd39c,(u,t)=>point(u,t))
    for (const [start,w,tint] of [[.678,.012,0xbb6842],[.715,.042,0xc77a4f],[.786,.012,0xb85f3e],[.966,.02,0xe5b578]]) {
      surface(22,2,tint,(u,t)=>point(u,start+t*w,.0018))
    }
  }
  function hook(x,y,span,z) {
    surface(8,12,0x9c6334,(u,t)=>{
      const a=t*3.6-.32
      return [x+span*.21*cos(tau*u),y+span*sin(a),z+.012*(1-cos(a))+.003*sin(tau*u),.68+.35*sin(a)]
    })
  }
  function windowPanel(name, centerZ, centerY, scale) {
    for (let i=0;i<positions.length;i+=3) {
      positions[i]=(positions[i]-230)*scale
      positions[i+1]=centerY+(247-positions[i+1])*scale
    }
    finish(name,Math.PI/2,-2.6,centerZ,.87)
  }
  // 藤篮背板、交错经纬、弧形包边与搭巾。
  hook(233,93,27,.025)
  surface(48,6,0x99603a,(u,t)=>[231+85*t*cos(tau*u),244+100*t*sin(tau*u),.007+.015*t*t,.66+.25*t])
  for(let j=0;j<16;j++){
    const y=155+j*6, w=83*Math.sqrt(1-((y-244)/102)**2)
    surface(30,2,0xb9804d,(u,t)=>[231+(u*2-1)*w,y+5*t,.025+.002*sin(15*u*Math.PI+j*3.14),.64+.35*sin(Math.PI*t)])
  }
  for(let j=0;j<13;j++){
    const x=156+j*12
    surface(2,16,0xb87942,(u,t)=>[x+4*u,244-t*94*Math.sqrt(1-((x-230)/83)**2),.025+.003*cos(15*Math.PI*t+j*Math.PI)])
  }
  function weave(u,v){
    const a=Math.PI*u
    return [231-(91-22*v)*cos(a),238+v*130+18*sin(a),.018+.116*sin(a)*(1-.2*v)]
  }
  surface(36,6,0x86502d,weave)
  for(let j=0;j<19;j++)surface(48,2,j%3===0?0xd8995d:0xc0874c,(u,t)=>{
    const [x,y,z]=weave(u,(j+t*.88)/19)
    return [x,y,z+.003+.004*cos(24*Math.PI*u+Math.PI*j),.74+.35*sin(t*Math.PI)]
  })
  for(let j=1;j<24;j++)surface(2,19,0xbf8145,(u,t)=>{
    const [x,y,z]=weave((j+(u-.5)*.42)/24,t)
    return [x,y,z+.003-.004*cos(t*Math.PI*19+j*Math.PI),.85+.23*sin(u*Math.PI)]
  })
  for(const back of [false,true])surface(72,6,0xe1a565,(u,t)=>{
    const a=u*Math.PI,b=t*tau,twist=.78+.21*cos(64*a+b)
    const [x,y,z]=back?[231-87*cos(a),240-99*sin(a),.033]:weave(u,0)
    return [x-7*cos(a)*cos(b),y+(back?-1:1)*7*sin(a)*cos(b),z+.021+.018*sin(b),twist]
  })
  cloth(221,237,107,162,-3,13,.146,.025,false)
  cloth(232,235,88,169,1,-57,.181,.03,false)
  windowPanel('basket-weave',2.48,1.61,.003055)

  // 胡桃木挂板、三枚弯钩，前后错层的条纹布巾。下摆贴近墙，给墙上的画留出净空。
  surface(32,12,0x96562e,(u,t)=>[95+209*u,60+43*t,.008+.014*sin(t*Math.PI),.88+.16*sin(7*u+34*t+sin(8*u))+.07*cos(13*u+49*t)])
  for(const y of [60,99])surface(30,3,0xbd8046,(u,t)=>[96+207*u,y+5*t,.011+.004*sin(t*Math.PI)])
  for(const x of [139,203,274]){
    hook(x,77,15,.028)
    surface(12,4,0xca8641,(s,t)=>[x+5*cos(tau*s)*t,86+5*sin(tau*s)*t,.053-.005*t*t,.72+.28*sin(tau*s)])
  }
  cloth(141,81,69,355,8,-61,.002,.003,true)
  cloth(202,81,55,376,-5,-72,.002,.003,true)
  cloth(140,82,91,275,-12,82,.009,.005,true)
  cloth(202,82,72,192,11,-45,.005,.003,true)
  cloth(202,82,79,314,1,-66,.011,.004,true)
  windowPanel('towel-rail',-1.01,1.4,.00318)

  return () => {
    for (const model of models) {
      model.removeFromParent()
      model.geometry.dispose()
      model.material.dispose()
    }
  }
}

// 左上垂落绿萝：上部叶丛与下部垂藤分层，共用一张透明贴图。
async function addPlant(page) {
  try {
    const canvas = await page.getCanvas('#tex-plant')
    if (page._disposed) return null
    const img = await loadCanvasImage(canvas, '/pages/kitchen/images/reference-plant-v2.webp')
    if (page._disposed) return null
    if (!(img.width > 0 && img.height > 0)) return null
    canvas.width = img.width
    canvas.height = img.height
    canvas.getContext('2d').drawImage(img, 0, 0, img.width, img.height)
    const texture = new THREE.CanvasTexture(canvas)
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false
    })
    // 透明双面平面每层只提交一次，避免两层产生四次绘制。
    material.forceSinglePass = true
    const h = 1.04
    const split = 0.60
    const upperScale = 0.92, lowerScale = 1.06
    const imageHeight = h / (split * upperScale + (1 - split) * lowerScale)
    const w = imageHeight * (img.width / img.height)
    // 分界取在稀疏藤茎处；两片绕同一藤茎接点微转，不重复整株。
    const joinU = 0.325
    const joinX = (joinU - 0.5) * w
    const joinY = h / 2 - split * imageHeight * upperScale
    const mesh = new THREE.Group()
    mesh.name = 'reference-plant'
    mesh.position.set(-1.26 * 1.18, 1.90, -1.46)
    const layers = [
      { name: 'foliage', fraction: split, vMin: 1 - split, scale: upperScale, angle: -8, z: 0.002, up: true },
      { name: 'trailing-vine', fraction: 1 - split, vMin: 0, scale: lowerScale, angle: 8, z: 0.032, up: false }
    ]
    layers.forEach((layer, index) => {
      const height = imageHeight * layer.fraction
      const geometry = new THREE.PlaneGeometry(w, height)
      geometry.translate((0.5 - joinU) * w, (layer.up ? 1 : -1) * height / 2, 0)
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) {
        uv.setY(i, layer.vMin + uv.getY(i) * layer.fraction)
      }
      const plane = new THREE.Mesh(geometry, material)
      plane.name = 'reference-plant-' + layer.name
      plane.position.set(joinX, joinY, layer.z)
      plane.rotation.y = layer.angle * Math.PI / 180
      plane.scale.setScalar(layer.scale)
      plane.renderOrder = index + 1
      mesh.add(plane)
    })
    const disposeHangings = hangingDecor(page.scene)
    page.scene.add(mesh)
    return {
      mesh, texture, material,
      dispose() {
        disposeHangings()
        mesh.removeFromParent()
        texture.dispose()
        material.dispose()
        mesh.children.forEach(plane => plane.geometry.dispose())
      }
    }
  } catch (e) {
    return null
  }
}

module.exports = { addPlant }
