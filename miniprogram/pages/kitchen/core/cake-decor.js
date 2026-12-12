const THREE = require('../libs/three.js')

function createSugarBump() {
  const size=64,data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const grain=((Math.imul(x+23,1103515245)^Math.imul(y+17,12345))>>>0)%19-9
    const value=127+grain+Math.round(2*Math.sin(x*.31+y*.27))
    data.set([value,value,value,255],4*(y*size+x))
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.colorSpace=THREE.NoColorSpace
  texture.needsUpdate=true
  return texture
}
const sugarBump=createSugarBump()

function heartShape(size) {
  const shape = new THREE.Shape()
  shape.moveTo(0, -.48 * size)
  shape.bezierCurveTo(-1.1 * size, .08 * size, -.47 * size, .85 * size, 0, .36 * size)
  shape.bezierCurveTo(.47 * size, .85 * size, 1.1 * size, .08 * size, 0, -.48 * size)
  return shape
}

function createDecorationModel(type, labelTexture) {
  const group = new THREE.Group()
  const materials = {}
  const material = color => {
    if (!materials[color]) materials[color] = new THREE.MeshStandardMaterial({ color, roughness: .56, metalness: 0, bumpMap:sugarBump, bumpScale:.0001 })
    return materials[color]
  }
  function sphere(color, position, scale) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), material(color))
    mesh.position.set(...position)
    mesh.scale.set(...scale)
    group.add(mesh)
    return mesh
  }
  function shapeMesh(shape, depth, color, position) {
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth, steps: 1, bevelEnabled: true, bevelSize: .001, bevelThickness: .001, bevelSegments: 2
    }), material(color))
    mesh.position.set(...position)
    group.add(mesh)
    return mesh
  }
  function eyes(y, distance, z, iris = 0x302722) {
    for (const side of [-1, 1]) {
      sphere(iris, [side * distance, y, z], [.0022, .003, .0015])
      sphere(0xffffff, [side * distance - .0005, y + .0009, z + .0012], [.00065, .0007, .0005])
    }
  }
  function stem() {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.0011, .0011, .036, 8), material(0xe8cf99))
    mesh.position.y = .015
    group.add(mesh)
  }
  function paws(color) {
    for (const side of [-1, 1]) {
      sphere(color, [side * .012, .006, .008], [.008, .006, .009])
      sphere(color, [side * .018, .024, .003], [.006, .011, .006])
    }
  }
  function nose(y, z) {
    sphere(0x65402f, [0, y, z], [.0023, .0017, .0015])
  }

  if (type === 'figure') {
    sphere(0xc99668, [0, .021, 0], [.017, .021, .013])
    sphere(0xd6aa7b, [0, .046, .001], [.018, .017, .014])
    for (const side of [-1, 1]) {
      sphere(0xc99668, [side * .014, .060, .001], [.007, .007, .005])
      sphere(0xf3cead, [side * .014, .060, .005], [.0035, .0035, .002])
    }
    paws(0xc99668)
    sphere(0xf1dab5, [0, .041, .013], [.009, .007, .0035])
    eyes(.049, .006, .014)
    nose(.043, .018)
    for (const side of [-1, 1]) sphere(0x66896f, [side * .005, .030, .013], [.006, .0035, .0025])
    sphere(0x45634d, [0, .030, .016], [.0025, .003, .002])
  } else if (type === 'nailong') {
    // R30 三视图：梨形黄身、大奶油肚皮、头顶两侧绿眼、垂臂、双粗腿及后尾。
    const BODY = 0xffcb22, BELLY = 0xffedaf, CLAW = 0x655039
    const jelly = new THREE.MeshPhysicalMaterial({ color: BODY, roughness: .30, metalness: 0,
      clearcoat: 1, clearcoatRoughness: .20, transmission: 0, transparent: false, opacity: 1, ior: 1.42 })
    const cream = jelly.clone(); cream.color.setHex(BELLY)
    const namedSphere = (name, color, position, scale, mat) => {
      const mesh = sphere(color, position, scale); mesh.name = 'nailong-' + name
      if (mat) mesh.material = mat
      return mesh
    }
    // 一体旋转轮廓；上身向后收窄，正面梨形、侧面腹部前突。
    const profile = new THREE.SplineCurve([
      [0,.010],[.009,.0105],[.015,.014],[.019,.023],[.019,.032],
      [.0175,.041],[.0135,.050],[.010,.057],[.0088,.063],[.0068,.0665],[0,.0675]
    ].map(p => new THREE.Vector2(...p))).getPoints(64)
    const geometry = new THREE.LatheGeometry(profile, 48), position = geometry.attributes.position
    const colors = [], yellow = new THREE.Color(BODY), light = new THREE.Color(0xffe58a)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const lean = .004 * THREE.MathUtils.clamp((y - .035) / .030, 0, 1)
      position.setZ(i, z * .80 - lean)
      // 背部中线的柔和竖高光贴在同一表面，无悬浮白条或透明背壳。
      const stripe = z < 0 ? .40 * Math.exp(-Math.pow(x / .0019, 2)) * Math.max(0, Math.sin((y - .018) / .044 * Math.PI)) : 0
      const color = yellow.clone().lerp(light, stripe); colors.push(color.r, color.g, color.b)
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    const bodyMaterial = jelly.clone(); bodyMaterial.color.setHex(0xffffff); bodyMaterial.vertexColors = true
    const body = new THREE.Mesh(geometry, bodyMaterial); body.name = 'nailong-body'; group.add(body)
    // 肚皮沿梨形身体贴合；边缘仅抬高 0.12mm，避免独立椭球像凸出的硬片。
    const bellyGeometry = new THREE.RingGeometry(0, 1, 64, 16), bellyPosition = bellyGeometry.attributes.position
    for (let i=0;i<bellyPosition.count;i++) {
      const u=bellyPosition.getX(i),v=bellyPosition.getY(i),x=u*.0163,y=.0305+v*.0173
      let radius=0
      for (let j=1;j<profile.length;j++) if (y>=profile[j-1].y && y<=profile[j].y) {
        const t=(y-profile[j-1].y)/(profile[j].y-profile[j-1].y)
        radius=THREE.MathUtils.lerp(profile[j-1].x,profile[j].x,t);break
      }
      const lean=.004*THREE.MathUtils.clamp((y-.035)/.030,0,1)
      const z=Math.sqrt(Math.max(0,radius*radius-x*x))*.80-lean+.00012+.0027*Math.max(0,1-u*u-v*v)
      bellyPosition.setZ(i,(z-.011)/.0073)
    }
    bellyGeometry.computeVertexNormals()
    const belly = new THREE.Mesh(bellyGeometry,cream); belly.name='nailong-belly'
    belly.position.set(0,.0305,.011); belly.scale.set(.0163,.0173,.0073); group.add(belly)
    for (const side of [-1, 1]) {
      const arm = namedSphere('arm-'+side, BODY, [side*.019,.035,.0005], [.0044,.0105,.0043], jelly)
      arm.rotation.z = side * .28
      namedSphere('hand-'+side, CLAW, [side*.022,.023,.0015], [.0032,.0038,.0033])
      for (let i=-1;i<=1;i++) namedSphere('finger-'+side+'-'+i, CLAW,
        [side*.022+i*.0016,.0205,.0032], [.001,.0021,.0015])
      namedSphere('leg-'+side, BODY, [side*.010,.0077,0], [.0057,.0065,.006], jelly)
      namedSphere('foot-'+side, CLAW, [side*.010,.003,.0025], [.0058,.0018,.0065])
      for (let i=-1;i<=1;i++) namedSphere('toe-'+side+'-'+i, CLAW,
        [side*.010+i*.0032,.0026,.008], [.0016,.0014,.002])
      namedSphere('eye-socket-'+side, BODY, [side*.008,.063,-.0007], [.004,.0043,.0038], jelly)
      const eye = namedSphere('eye-'+side, 0x4fae5a, [side*.0088,.0632,.0021], [.003,.0034,.0018])
      eye.rotation.y = side*.4
      const pupil = namedSphere('pupil-'+side, 0x151b12, [side*.0091,.0631,.00365], [.0014,.002,.0008])
      pupil.rotation.y = side*.4
      namedSphere('eye-light-'+side, 0xffffff, [side*.009-.00045,.0642,.00425], [.00045,.0006,.00035])
    }
    const mouthCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.002,.0573,.0054),
      new THREE.Vector3(0,.0585,.006), new THREE.Vector3(.002,.0573,.0054))
    const mouth = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve,16,.00028,6,false),material(BELLY))
    mouth.name = 'nailong-mouth'; group.add(mouth)
    // 黄色锥形尾巴从后腰连续收尖；总占位仍在厨房既有 26mm 半径内。
    const tailCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0,.021,-.010),
      new THREE.Vector3(0,.014,-.020),new THREE.Vector3(0,.016,-.0255))
    const tailGeometry = new THREE.TubeGeometry(tailCurve,20,1,16,false), tailPosition = tailGeometry.attributes.position
    for (let i=0;i<=20;i++) {
      const t=i/20,center=tailCurve.getPointAt(t),radius=.0057*Math.pow(1-t,.9)
      for (let j=0;j<=16;j++) {
        const k=i*17+j
        tailPosition.setXYZ(k,center.x+(tailPosition.getX(k)-center.x)*radius,
          center.y+(tailPosition.getY(k)-center.y)*radius,center.z+(tailPosition.getZ(k)-center.z)*radius)
      }
    }
    tailGeometry.computeVertexNormals()
    const tail = new THREE.Mesh(tailGeometry,jelly); tail.name = 'nailong-tail'; group.add(tail)
  } else if (type === 'bunny') {
    sphere(0xfff1d9, [0, .019, 0], [.016, .020, .012])
    sphere(0xfff7e9, [0, .044, .001], [.018, .016, .013])
    for (const side of [-1, 1]) {
      sphere(0xfff1d9, [side * .009, .067, .001], [.0055, .018, .005])
      sphere(0xe7b7b9, [side * .009, .069, .005], [.0026, .012, .0015])
      sphere(0xedb2ad, [side * .012, .039, .012], [.003, .002, .0015])
    }
    paws(0xfff1d9)
    eyes(.045, .006, .013)
    sphere(0xc77b83, [0, .038, .015], [.002, .0015, .0015])
  } else if (type === 'cat') {
    sphere(0xf8efdf, [0, .019, 0], [.016, .020, .012])
    sphere(0xfbf2e2, [0, .044, 0], [.019, .017, .014])
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.008, .017, 3), material(0x856959))
      ear.position.set(side * .013, .061, 0)
      ear.rotation.y = Math.PI / 2
      group.add(ear)
      sphere(0x91735f, [side * .011, .046, .010], [.007, .008, .0035])
    }
    paws(0xf8efdf)
    eyes(.047, .008, .0145, 0x538aa6)
    sphere(0xdaaa9b, [0, .039, .015], [.0022, .0017, .0015])
    const tail = sphere(0x91735f, [.016, .013, -.006], [.006, .006, .021])
    tail.rotation.y = -.6
  } else if (type === 'panda') {
    sphere(0xf9f3e4, [0, .020, 0], [.019, .022, .014])
    sphere(0xfffaef, [0, .045, 0], [.020, .018, .014])
    for (const side of [-1, 1]) {
      sphere(0x353834, [side * .015, .061, 0], [.007, .007, .005])
      sphere(0x353834, [side * .008, .047, .0115], [.006, .007, .003])
    }
    paws(0x353834)
    eyes(.047, .008, .0145)
    nose(.039, .015)
    const leaf = sphere(0x6d9363, [0, .025, .016], [.003, .014, .002])
    leaf.rotation.z = -.65
  } else if (type === 'heartPick' || type === 'starPick' || type === 'plaque') {
    stem()
    if (type === 'heartPick') {
      shapeMesh(heartShape(.020), .003, 0xf1d6be, [0, .043, -.002])
      shapeMesh(heartShape(.017), .002, 0xbc4c63, [0, .043, .001])
    } else if (type === 'starPick') {
      const star = new THREE.Shape()
      for (let i = 0; i < 10; i++) {
        const angle = Math.PI / 2 + i * Math.PI / 5
        const radius = i % 2 ? .0085 : .019
        const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius
        if (i) star.lineTo(x, y)
        else star.moveTo(x, y)
      }
      star.closePath()
      shapeMesh(star, .004, 0xf3c85c, [0, .045, -.002])
    } else {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(.053, .026, .004), material(0xe7b8b0))
      mesh.position.y = .046
      group.add(mesh)
      if (labelTexture) {
        const face = new THREE.Mesh(new THREE.PlaneGeometry(.047, .020),
          new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true }))
        face.position.set(0, .046, .0022)
        group.add(face)
      } else {
        shapeMesh(heartShape(.009), .001, 0xb95a69, [0, .046, .002])
      }
    }
  } else if (type === 'rainbow') {
    const colors = [0xd99594, 0xe8ba72, 0xf1dea0, 0x90ac94, 0x91b2bc]
    colors.forEach((color, index) => {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(.025 - index * .004, .0025, 8, 30, Math.PI), material(color))
      arch.position.set(0, .013, -.0007 * index)
      group.add(arch)
    })
    for (const side of [-1, 1]) {
      sphere(0xfff2d7, [side * .024, .010, .002], [.012, .007, .006])
      sphere(0xfff2d7, [side * .020, .014, .002], [.007, .007, .006])
    }
  } else if (type === 'flower') {
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      const petal = sphere(0xfff3da, [Math.sin(angle) * .011, .005, Math.cos(angle) * .011], [.0055, .003, .011])
      petal.rotation.y = angle
    }
    sphere(0xedbd4d, [0, .008, 0], [.007, .004, .007])
  } else if (type === 'macaron') {
    sphere(0xe5a5af, [0, .007, 0], [.020, .007, .018])
    sphere(0xf8e8c9, [0, .013, 0], [.019, .003, .017])
    sphere(0xeeb5ba, [0, .019, 0], [.020, .007, .018])
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.018, .0015, 6, 24), material(0xd88f9f))
    rim.rotation.x = Math.PI / 2
    rim.scale.z = .9
    rim.position.y = .009
    group.add(rim)
  } else if (type === 'bow') {
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(.010, .0035, 8, 20), material(0xd88b9b))
      loop.scale.set(1.25, .75, .55)
      loop.position.set(side * .011, .012, 0)
      loop.rotation.z = side * .3
      group.add(loop)
      const ribbon = sphere(0xe5a0ac, [side * .009, .006, .005], [.006, .009, .002])
      ribbon.rotation.z = -side * .45
    }
    sphere(0xeab1b9, [0, .012, .003], [.005, .006, .004])
  }
  group.userData.type = type
  group.userData.radius = ['rainbow', 'plaque'].includes(type) ? .031 : .026
  return group
}

module.exports = { createDecorationModel }
