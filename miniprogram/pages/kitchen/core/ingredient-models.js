// 轮廓建模 + 共用材质/几何。纸袋与奶瓶用不透明材质，仅油瓶保留单层透明外壳。
function buildIngredients(THREE, mats) {
  const group = new THREE.Group(), items = {}, contents = {}, eggMeshes = []
  const material = (color, roughness = .65) => new THREE.MeshStandardMaterial({ color, roughness })
  const cream = material(0xfff2db), blue = material(0x6c92a0), gold = material(0xc5a14f)
  const lathe = (points, mat, segments = 24) => new THREE.Mesh(new THREE.LatheGeometry(points.map(p => new THREE.Vector2(...p)), segments), mat)
  const add = (parent, geometry, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }
  const flour = new THREE.Group()
  const pouch = lathe([[0,0],[.031,.002],[.039,.016],[.036,.095],[.032,.113],[.036,.125],[.035,.132]], material(0xe4d4b5))
  pouch.scale.z = .66
  const position = pouch.geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), theta = Math.atan2(position.getX(i), position.getZ(i))
    const crease = 1 + .035 * Math.sin(theta * 5 + y * 45)
    position.setX(i, position.getX(i) * crease)
    position.setZ(i, position.getZ(i) * crease)
  }
  pouch.geometry.computeVertexNormals()
  flour.add(pouch)
  const seam = add(flour, new THREE.BoxGeometry(.068, .006, .0015), cream, 0, .117, .024)
  seam.rotation.z = -.03
  const flourInner = add(flour, new THREE.CylinderGeometry(.029, .029, .09, 20), material(0xf9f0df, .95), 0, .05, 0)
  flourInner.scale.z = .64
  contents.flour = { mesh: flourInner, height: .09, bottom: .005 }
  items.flour = flour

  const milk = new THREE.Group()
  milk.add(lathe([[0,0],[.022,.002],[.025,.008],[.025,.088],[.021,.101],[.011,.111],[.011,.126]], material(0xf7f5e9, .32)))
  // 蓝色腰带已移除：新奶盒由贴图+标签牌表现，旧腰带会在盒身外露出波纹边
  const milkCap = add(milk, new THREE.CylinderGeometry(.013, .013, .008, 16), blue, 0, .128, 0)
  milk.userData.cap = milkCap
  const milkInner = add(milk, new THREE.CylinderGeometry(.02, .02, .08, 20), cream, 0, .045, 0)
  contents.milk = { mesh: milkInner, height: .08, bottom: .005 }
  items.milk = milk

  const oil = new THREE.Group()
  const glass = new THREE.MeshStandardMaterial({ color: 0xf6e6c3, transparent: true, opacity: .22, roughness: .22, depthWrite: false })
  const bottle = lathe([[0,0],[.024,.002],[.028,.009],[.027,.079],[.023,.092],[.012,.105],[.011,.122]], glass)
  oil.add(bottle)
  const oilInner = add(oil, new THREE.CylinderGeometry(.023, .025, .07, 24), material(0xd9a93e, .26), 0, .04, 0)
  contents.oil = { mesh: oilInner, height: .07, bottom: .005 }
  const cap = add(oil, new THREE.CylinderGeometry(.013, .013, .012, 16), gold, 0, .122, 0)
  oil.userData.cap = cap
  add(oil, new THREE.TorusGeometry(.026, .0012, 4, 24), gold, 0, .017, 0).rotation.x = Math.PI / 2
  items.oil = oil

  const sugar = new THREE.Group()
  // 细砂糖：矮胖玻璃罐 + 白色糖体 + 蜂蜜金盖，与面粉纸袋、奶瓶、油瓶区分开
  const jarGlass = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, transparent: true, opacity: .26, roughness: .2, depthWrite: false })
  sugar.add(lathe([[0,0],[.03,.002],[.034,.01],[.034,.074],[.028,.087],[.021,.093],[.021,.103]], jarGlass))
  const sugarInner = add(sugar, new THREE.CylinderGeometry(.03, .03, .068, 24), material(0xfdfbf6, .92), 0, .039, 0)
  contents.sugar = { mesh: sugarInner, height: .068, bottom: .005 }
  const sugarCap = add(sugar, new THREE.CylinderGeometry(.023, .023, .011, 20), material(0xb98a4a, .6), 0, .108, 0)
  sugar.userData.cap = sugarCap
  items.sugar = sugar

  const eggs = new THREE.Group()
  const trayMat = material(0xbca780, .98)
  add(eggs, new THREE.BoxGeometry(.172, .009, .054), trayMat, 0, .0045, 0)
  const cupGeometry = new THREE.TorusGeometry(.0185, .003, 5, 16)
  const eggGeometry = new THREE.SphereGeometry(.021, 24, 18)
  const vertices = eggGeometry.attributes.position
  for (let i = 0; i < vertices.count; i++) {
    const taper = 1 - Math.max(0, vertices.getY(i) / .019) * .18
    vertices.setX(i, vertices.getX(i) * taper)
    vertices.setZ(i, vertices.getZ(i) * taper)
  }
  eggGeometry.computeVertexNormals()
  const eggMaterial = material(0xf0dcc0, .78)
  for (const x of [-.06,-.02,.02,.06]) {
    add(eggs, cupGeometry, trayMat, x, .013, 0).rotation.x = Math.PI / 2
    const egg = add(eggs, eggGeometry, eggMaterial, x, .032, 0)
    egg.scale.y = 1.3
    eggMeshes.push(egg)
  }
  items.eggs = eggs
  Object.values(items).forEach(item => group.add(item))
  return { group, items, eggMeshes, contents }
}

module.exports = { buildIngredients }
