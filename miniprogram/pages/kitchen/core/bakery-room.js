const { paintedWall } = require('./painted-walls.js')
// Four inward-facing walls share one atlas. Each quad samples only its own elevation.
function surfaceTexture(T, sample) {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) pixels.set(sample(x, y), (y * size + x) * 4)
  }
  const map = new T.DataTexture(pixels, size, size, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipMapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

function counterCloth(T, tableTop) {
  const weave = surfaceTexture(T, (x, y) => {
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
  room.add(counterCloth(T, tableTop))
  const plane = (name, width, height, pos, rot, material) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(width, height), material)
    mesh.name = name
    mesh.position.set(...pos)
    mesh.rotation.set(...rot)
    room.add(mesh)
    return mesh
  }
  const walls = []
  const width = 4.4, depth = 3.8, height = 2.65
  const back = -1.5, front = back + depth, middle = (back + front) / 2
  const wallMat = new T.MeshBasicMaterial({ color: 0xe5e2d7, vertexColors: true, toneMapped: false, side: T.DoubleSide })
  const faces = [
    ['shelves', width, [0,height/2,back], 0],
    ['window', depth, [-width/2,height/2,middle], Math.PI/2],
    ['herbs', depth, [width/2,height/2,middle], -Math.PI/2],
    ['door', width, [0,height/2,front], Math.PI]
  ]
  faces.forEach(([name, span, pos, yaw], index) => {
    const wall = new T.Mesh(paintedWall(T, index, span, height), wallMat)
    wall.name = name
    wall.position.set(...pos)
    wall.rotation.y = yaw
    room.add(wall)
    walls.push(wall)
  })
  const grain = surfaceTexture(T, (x,y) => {
    const line = Math.sin(y * Math.PI/8 + 0.7*Math.sin(x*Math.PI/64))
    const fleck = 3*Math.sin((x*13+y*29)*Math.PI/16)
    const shade = line*6 + fleck - (y % 32 < 1 ? 22 : 0)
    return [196+shade,144+shade,97+shade,255]
  })
  grain.colorSpace=T.SRGBColorSpace
  grain.repeat.set(2,2)
  wood.color.setHex(0xffffff)
  wood.map = grain
  const tile = surfaceTexture(T, (x,y) => {
    const row=Math.floor(y/32), offset=row%2?32:0, boardX=(x+offset)%64
    const grain=4*Math.sin(y*.42+Math.sin(x*.06)*1.2)+2*Math.sin(x*.74+y*.13)
    const seam=boardX<2||y%32<2?18:0
    return [128+grain-seam,78+grain*.72-seam*.72,46+grain*.48-seam*.42,255]
  })
  tile.colorSpace=T.SRGBColorSpace
  tile.repeat.set(6,5)
  plane('floor', width,depth,[0,0,middle],[-Math.PI/2,0,0], new T.MeshStandardMaterial({map:tile,roughness:0.9}))
  const ceiling = grain.clone()
  ceiling.needsUpdate = true
  ceiling.repeat.set(2,6)
  plane('ceiling',width,depth,[0,height,middle],[Math.PI/2,0,0],new T.MeshBasicMaterial({color:0xfff5df,map:ceiling}))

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
      gl_FragColor=vec4(1.,.97,.88,.12*edge.x*edge.y*frame*leaves);
    }`
  })
  plane('sun-on-floor',width,depth,[0,.002,middle],[-Math.PI/2,0,0],light)
  plane('sun-on-counter',2.4,1.2,[0,tableTop+.0015,0],[-Math.PI/2,0,0],light)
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
module.exports = { buildRoom }
