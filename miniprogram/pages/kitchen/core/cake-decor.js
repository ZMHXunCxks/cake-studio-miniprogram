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
    // R14：按参考图重建为站姿——双臂上举、圆肚皮、绿眼、单脚支撑。
    // 尺寸压在 0.06~0.075 米，与其他顶面装饰一致；商品键 nailong 不变。
    const BODY = 0xf7c73d, HEAD = 0xffd64b, BELLY = 0xffedaf, CLAW = 0x8e612e
    // 身体：上窄下宽的梨形
    sphere(BODY, [0, .030, 0], [.020, .026, .016])
    sphere(BODY, [0, .019, 0], [.017, .016, .014])
    // 头部：圆润无角，与身体连成一体
    sphere(HEAD, [0, .054, .001], [.018, .016, .015])
    // 圆肚皮：占身体正面大部分
    sphere(BELLY, [0, .026, .0125], [.0145, .0185, .0045])
    // 眼睛：绿虹膜 + 黑瞳孔，间距较宽显得憨
    for (const side of [-1, 1]) {
      sphere(0x4fae5a, [side * .0075, .056, .0128], [.0034, .0042, .0022])
      sphere(0x1a1a1a, [side * .0075, .0562, .0142], [.0019, .0024, .0012])
      sphere(0xffffff, [side * .0075 - .0008, .0572, .0148], [.0007, .0008, .0005])
    }
    // 嘴：一条上弯的细线（微笑），不做成立体嘴
    for (let i = -2; i <= 2; i++) {
      const t = i / 2
      sphere(0x9f672c, [t * .0052, .0495 + .0011 * t * t, .0146], [.0014, .00055, .0005])
    }
    // 双臂上举过头，末端深棕手爪（手臂收窄，避免蛋糕顶面放不下）
    for (const side of [-1, 1]) {
      const arm = sphere(BODY, [side * .0185, .054, 0], [.0052, .0135, .0052])
      arm.rotation.z = -side * .48
      const claw = sphere(CLAW, [side * .0245, .0655, 0], [.0046, .0052, .0044])
      claw.rotation.z = -side * .48
      // 小耳朵
      sphere(0xffe396, [side * .0095, .0655, -.001], [.0034, .0042, .0028])
    }
    // 单脚站立：一条腿支撑，另一条腿外展成 Y 形
    const leg = sphere(BODY, [0, .0085, 0], [.0062, .0095, .0062])
    sphere(CLAW, [0, .0018, .003], [.0078, .0032, .0088])
    const leg2 = sphere(BODY, [-.0105, .0125, 0], [.0052, .0088, .0052])
    leg2.rotation.z = -.95
    sphere(CLAW, [-.0165, .0175, .001], [.0046, .0038, .0052])
    // 小尾巴
    const tail = sphere(0xf4bb30, [.014, .014, -.015], [.0062, .0062, .0125])
    tail.rotation.x = -.45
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
