const fixed = require('./fixed-pixels.js')
// Four inward-facing walls share one atlas. Each quad samples only its own elevation.
const { loadCanvasImage } = require('./canvas-image.js')

function surfaceTexture(T, key, sample) {
  const size = 128
  const pixels = fixed.read(key,()=>{
    const pixels = new Uint8Array(size * size * 4)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) pixels.set(sample(x, y), (y * size + x) * 4)
    }
    return pixels
  })
  const map = new T.DataTexture(pixels, size, size, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

function counterCloth(T, tableTop) {
  const weave = surfaceTexture(T, 'weave', (x, y) => {
    const threads = 2.2 * Math.cos(x * Math.PI / 2) + 2.5 * Math.sin(y * Math.PI / 2)
    const stripe = (x >= 7 && x < 10) || (x >= 14 && x < 16)
    const cross = y >= 7 && y < 9
    const warpBand = x >= 21 && x < 47 ? .22 : 0
    const weftBand = y >= 21 && y < 47 ? .17 : 0
    const ink = warpBand + weftBand + (stripe ? .38 : 0) + (cross ? .18 : 0)
    return [229 - 120 * ink + threads, 231 - 85 * ink + threads, 221 - 76 * ink + threads, 255]
  })
  weave.colorSpace = T.SRGBColorSpace
  const material = new T.MeshStandardMaterial({ map: weave, roughness: 1, side: T.DoubleSide })
  const columns = 48, positions = [], uv = [], indices = []
  // The work surface stays flat under the cut sponge. Only the front hem hangs free.
  const rows = [[-.600, 0], [.585, 0], [.602, -.002], [.608, -.014], [.611, -.065], [.613, -.113]]
  rows.forEach(([z, y], row) => {
    for (let col = 0; col <= columns; col++) {
      const x = (col / columns - .5) * 2.397
      const hang = Math.max(0, -y / .113)
      const fold = Math.sin(15 * x + .6 * Math.sin(5 * x))
      positions.push(x, tableTop + .0007 + y + .004 * fold * hang, z + .012 * fold * hang)
      uv.push((x + 1.2) / .124, (z + .60 - y) / .124)
      if (row && col) {
        const d = row * (columns + 1) + col
        indices.push(d - columns - 2, d - 1, d, d - columns - 2, d, d - columns - 1)
      }
    }
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'counter-cloth'
  return mesh
}

function buildRoom(T, scene, tableTop, wood) {
  const room = new T.Group()
  room.name = 'bakery-room'
  scene.add(room)
  // 游戏加载厨房套件后不显示旧台布，避免重复创建和释放。
  const plane = (name, width, height, pos, rot, material) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(width, height), material)
    mesh.name = name
    mesh.position.set(...pos)
    mesh.rotation.set(...rot)
    room.add(mesh)
    return mesh
  }
  const walls = []
  const width = 5.2, depth = 4.6, height = 2.85
  const back = -1.5, front = back + depth, middle = (back + front) / 2
  const wallMat = new T.MeshBasicMaterial({ toneMapped: false, side: T.DoubleSide })
  // 方案 C：墙面只用平面贴图（整张效果图当背景），不再生成浮雕几何
  const flatWall = (index, span) => {
    const geo = new T.PlaneGeometry(span, height)
    const u0 = (index % 2) * 0.5
    const v0 = index < 2 ? 0.5 : 0
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      // 0.4995 而非 0.5：避免顶点落在图集格子边界（uv=1.0 会越界到下一格）
      uv.setXY(i, u0 + uv.getX(i) * 0.4995, v0 + uv.getY(i) * 0.4995)
    }
    uv.needsUpdate = true
    if (index === 1) {
      // 窗墙缺墙脚线：复用后墙底部 17 像素，保持原画颜色、高度和零出墙厚度。
      const skirtH = height * 17 / 512, edge = -height / 2 + skirtH
      const positions = Array.from(geo.attributes.position.array), uvs = Array.from(uv.array)
      positions[7] = positions[10] = edge
      const topV = 0.5 + skirtH / height * 0.4995
      uvs[5] = uvs[7] = topV
      positions.push(-span / 2, edge, 0, span / 2, edge, 0,
        -span / 2, -height / 2, 0, span / 2, -height / 2, 0)
      uvs.push(0, topV, 0.4995, topV, 0, 0.5, 0.4995, 0.5)
      const patched = new T.BufferGeometry()
      patched.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      patched.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
      patched.setIndex([0, 2, 1, 2, 3, 1, 4, 6, 5, 6, 7, 5])
      patched.computeVertexNormals()
      geo.dispose()
      return patched
    }
    return geo
  }
  const faces = [
    ['shelves', width, [0,height/2,back], 0],
    ['window', depth, [-width/2,height/2,middle], Math.PI/2],
    ['herbs', depth, [width/2,height/2,middle], -Math.PI/2],
    ['door', width, [0,height/2,front], Math.PI]
  ]
  faces.forEach(([name, span, pos, yaw], index) => {
    const wall = new T.Mesh(flatWall(index, span), wallMat)
    wall.name = name
    wall.position.set(...pos)
    wall.rotation.y = yaw
    room.add(wall)
    walls.push(wall)
  })
  const grain = surfaceTexture(T, 'grain', (x,y) => {
    const line = Math.sin(y * Math.PI/8 + 0.7*Math.sin(x*Math.PI/64))
    const fleck = 3*Math.sin((x*13+y*29)*Math.PI/16)
    const shade = line*6 + fleck - (y % 32 < 1 ? 22 : 0)
    return [196+shade,144+shade,97+shade,255]
  })
  grain.colorSpace=T.SRGBColorSpace
  grain.repeat.set(2,2)
  wood.color.setHex(0xffffff)
  wood.map = grain
  plane('floor', width,depth,[0,0,middle],[-Math.PI/2,0,0], new T.MeshStandardMaterial({color:0x7d4c2c,roughness:0.46,metalness:0.03}))
  // 纯木吊顶：warm_oak 由现有材质流程接入 mat-wood.jpg，不另建贴图。
  const ceiling = plane('ceiling',width,depth,[0,height,middle],[Math.PI/2,0,0],
    new T.MeshStandardMaterial({name:'warm_oak',color:0xffffff,roughness:0.62,metalness:0}))
  // R6 候选 D：线性 RGB 乘色，固定暖光下呈更橙的木色。
  ceiling.material.color.setRGB(4.66, 8.35, 19.32)
  ceiling.material.userData.preserveWoodFinish = true
  const ceilingUV = ceiling.geometry.attributes.uv
  for (let i = 0; i < ceilingUV.count; i++) {
    const u = ceilingUV.getX(i), v = ceilingUV.getY(i)
    // 512px 木纹每米重复一次；木纹沿房间短边（z）铺设。
    ceilingUV.setXY(i, v * depth, u * width)
  }
  ceilingUV.needsUpdate = true
  // R2（N12 方案 B 已选定）：梁与檐口提亮到中间色，饱和度按用户要求再淡。
  // 上一轮只收窄乘色通道差（[1.24,.95,.72]→[1.14,.95,.78]），实测平均差仅 0.20/255、
  // 变化像素 0.0%，肉眼完全不可辨 —— 实际没解决问题。根因是共享木纹贴图本身饱和度 0.841，
  // ACES + 暖光下材质乘色的影响被压缩到几乎无效（蓝通道乘 8 倍饱和度仅 0.851→0.764）。
  // 现改为：给梁/檐口单独一份去饱和贴图副本（material-kit.js 的 loadDesaturatedWood），
  // 乘色回到中性 [1,1,1]。顶面、货架、面包柜等共用原贴图的物体不受影响。
  // 实测梁饱和度 0.851→0.743；再往上（去饱和 75%/88%）会发灰、失去木纹层次，故定在 60%。
  const BEAM_DESATURATE = 0.6
  const beamMat = new T.MeshStandardMaterial({ name: 'warm_oak', color: 0xffffff, roughness: 0.88 })
  beamMat.color.setRGB(1, 1, 1)
  beamMat.userData.preserveWoodFinish = true
  beamMat.userData.desaturate = BEAM_DESATURATE
  for (const [index, x] of [-1.5, 0, 1.5].entries()) {
    const beam = new T.Mesh(new T.BoxGeometry(0.22, 0.075, depth), beamMat)
    beam.name = `ceiling-beam-${index}`
    beam.position.set(x, 2.775 + 0.075 / 2, middle)
    room.add(beam)

    // 吊灯已移除：只保留三根外露横梁，不安装吊灯。
  }

  // 板缝合为一个网格，避免每条缝增加一次绘制；不改变原顶面的封闭结构。
  // R2：板缝按方案 B 加宽到 0.008、亮度比降到 0.5，让木板拼缝在抬头机位清晰可见。
  const boardCount = 20, boardWidth = width / boardCount, seamWidth = 0.008
  const seamPositions = [], seamIndices = []
  for (let i = 1; i < boardCount; i++) {
    const x = -width / 2 + i * boardWidth, base = seamPositions.length / 3
    seamPositions.push(x-seamWidth/2,height-0.001,back, x+seamWidth/2,height-0.001,back,
      x-seamWidth/2,height-0.001,front, x+seamWidth/2,height-0.001,front)
    seamIndices.push(base,base+1,base+2, base+2,base+1,base+3)
  }
  const seamGeometry = new T.BufferGeometry()
  seamGeometry.setAttribute('position',new T.Float32BufferAttribute(seamPositions,3))
  seamGeometry.setIndex(seamIndices)
  seamGeometry.computeVertexNormals()
  const seamMat = beamMat.clone()
  seamMat.color.copy(ceiling.material.color).multiplyScalar(0.5)
  const seams = new T.Mesh(seamGeometry,seamMat)
  seams.name = 'ceiling-board-seams'
  seams.userData = {boardWidth,seamWidth}
  room.add(seams)

  // 檐口沿用梁的暖木纹与去饱和副本（与梁同值，保持尺寸、位置与数量）。
  const corniceMat = new T.MeshStandardMaterial({ name: 'warm_oak', color: 0xffffff, roughness: 0.9 })
  corniceMat.color.setRGB(1, 1, 1)
  corniceMat.userData.preserveWoodFinish = true
  corniceMat.userData.desaturate = BEAM_DESATURATE
  const corniceH = 0.05, corniceD = 0.05
  const corniceY = height - corniceH / 2
  const corniceSpecs = [
    [width, corniceD, 0, back + corniceD / 2],
    [width, corniceD, 0, front - corniceD / 2],
    [corniceD, depth, -width / 2 + corniceD / 2, middle],
    [corniceD, depth, width / 2 - corniceD / 2, middle]
  ]
  corniceSpecs.forEach(([w, d, x, z], index) => {
    const trim = new T.Mesh(new T.BoxGeometry(w, corniceH, d), corniceMat)
    trim.name = `ceiling-cornice-${index}`
    trim.position.set(x, corniceY, z)
    room.add(trim)
  })

  // Project the same mullioned window onto both horizontal receivers, clipping at the table edge.
  const light = new T.ShaderMaterial({
    uniforms: {}, transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2,
    vertexShader:'varying vec3 wp; void main(){ vec4 world=modelMatrix*vec4(position,1.); wp=world.xyz; gl_Position=projectionMatrix*viewMatrix*world; }',
    fragmentShader:`varying vec3 wp;
    void main(){
      float travel=wp.x+2.2;
      vec2 win=vec2(wp.z+travel*.24-.40, wp.y+travel*.56-1.93);
      vec2 edge=vec2(1.)-smoothstep(vec2(.51,.51),vec2(.58,.58),abs(win));
      float frame=smoothstep(.012,.035,abs(win.x))*smoothstep(.012,.035,abs(win.y));
      frame*=smoothstep(.010,.029,abs(abs(win.x)-.28));
      float leaves=.83+.17*sin(win.x*27.+sin(win.y*31.))*cos(win.y*22.+win.x*13.);
      gl_FragColor=vec4(1.,.97,.88,.22*edge.x*edge.y*frame*leaves);
    }`
  })
  plane('sun-on-floor',width,depth,[0,.002,middle],[-Math.PI/2,0,0],light)
  // R4：光斑高出桌面 4mm，斜视角下边缘会浮在桌板棱线外侧形成楔形；四边各内缩 15mm 收进桌板轮廓内。
  plane('sun-on-counter',2.37,1.17,[0,tableTop+.004,-0.08],[-Math.PI/2,0,0],light)
  // A pair of soft light shafts ends at the counter and fades along the incoming rays.
  const shaftMat = new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v; void main(){float w=sin(3.14159*v.x);float tail=1.-smoothstep(.4,1.,v.y); gl_FragColor=vec4(1.,.92,.71,.018*w*w*tail);}'
  })
  for (const z of [-.12,.54]) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute([
      -2.19,2.08,z, -2.19,2.08,z+.22, .02,.86,z-.52, .02,.86,z-.19
    ],3))
    geo.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,0,1,1,1],2))
    geo.setIndex([0,1,2,2,1,3])
    room.add(new T.Mesh(geo,shaftMat))
  }
  return walls
}

async function applyFloorTexture(page, T) {
  try {
    const canvas = null
    if (page._disposed) return false
    const image = await loadCanvasImage(canvas, '/pages/kitchen/images/floor-wood.jpg')
    if (page._disposed) return false
    const tile = new T.Texture(image)
    tile.needsUpdate = true
    tile.colorSpace = T.SRGBColorSpace
    tile.wrapS = tile.wrapT = T.RepeatWrapping
    tile.repeat.set(7, 6)
    const material = page.scene.getObjectByName('floor').material
    material.map = tile
    material.color.setHex(0xffffff)
    material.needsUpdate = true
    page._floorTextureStatus = 'ready'
    return true
  } catch (error) {
    page._floorTextureStatus = 'fallback'
    console.warn('地板贴图加载失败，使用胡桃色地板', error.message)
    return false
  }
}

module.exports = { buildRoom, applyFloorTexture }
