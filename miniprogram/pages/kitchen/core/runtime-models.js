const THREE = require('../libs/three.js')

// 转盘顶面：同心车削纹 + 偏心釉点（转动时的视觉参照）
function turntableFaceTexture() {
  const s = 128
  const px = new Uint8Array(s * s * 4)
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const u = x / (s - 1), v = y / (s - 1)
      const r = Math.hypot(u - .5, v - .5)
      const rings = Math.sin(r * 92) * 3.4
      let rr = 244 + rings, gg = 216 + rings, bb = 184 + rings
      if (Math.hypot(u - .68, v - .42) < .020) { rr = 201; gg = 138; bb = 92 }
      const k = (y * s + x) * 4
      px[k] = Math.min(255, Math.max(0, rr))
      px[k + 1] = Math.min(255, Math.max(0, gg))
      px[k + 2] = Math.min(255, Math.max(0, bb))
      px[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(px, s, s, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

// 加厚转盘：顶面 0.0375（安装到 y=0.9 后世界顶面 0.9375，蛋糕落点 0.938 不变）
function buildTurntable() {
  const group = new THREE.Group()
  group.name = 'turntable_model'

  const footMat = new THREE.MeshStandardMaterial({ color: 0xd8b18a, roughness: 0.55, metalness: 0, envMapIntensity: 0.35 })
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf3d2b2, roughness: 0.34, metalness: 0, envMapIntensity: 0.40 })

  // 参考 K20：薄盘面 + 明显高柱 + 圆底盘（柱露出约 22mm）
  const footProfile = [
    [0.001, 0], [0.108, 0], [0.113, 0.0028], [0.111, 0.0070],
    [0.094, 0.0112], [0.064, 0.0145], [0.056, 0.018], [0.056, 0.030], [0.070, 0.0365]
  ].map(p => new THREE.Vector2(p[0], p[1]))
  group.add(new THREE.Mesh(new THREE.LatheGeometry(footProfile, 40), footMat))

  // 底盘上的细装饰环（参考图底盘表面的分界线）
  const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.089, 0.0018, 6, 40), footMat)
  footRing.rotation.x = Math.PI / 2
  footRing.position.y = 0.0100
  group.add(footRing)

  const plateProfile = [
    [0, 0.0365], [0.150, 0.0365], [0.172, 0.0385], [0.182, 0.0425],
    [0.185, 0.0485], [0.185, 0.0525], [0.183, 0.054], [0.176, 0.0545], [0, 0.0545]
  ].map(p => new THREE.Vector2(p[0], p[1]))
  group.add(new THREE.Mesh(new THREE.LatheGeometry(plateProfile, 48), plateMat))

  const faceTex = turntableFaceTexture()
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(0.174, 48),
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.36, metalness: 0, envMapIntensity: 0.40 })
  )
  top.rotation.x = -Math.PI / 2
  top.position.y = 0.0546
  group.add(top)

  // 非对称铜弧：转动时肉眼可辨
  const copper = new THREE.MeshStandardMaterial({ color: 0xc98a5c, roughness: 0.38, metalness: 0.60, envMapIntensity: 0.45 })
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.1845, 0.0022, 6, 12, 0.42), copper)
  arc.rotation.x = Math.PI / 2
  arc.position.y = 0.052
  group.add(arc)

  const groove = new THREE.Mesh(
    new THREE.TorusGeometry(0.150, 0.0012, 6, 48),
    new THREE.MeshStandardMaterial({ color: 0xd8ac86, roughness: 0.50, metalness: 0, envMapIntensity: 0.30 })
  )
  groove.rotation.x = Math.PI / 2
  groove.position.y = 0.0544
  group.add(groove)

  // 盘壁分界环：俯视时也能看出盘体厚度
  const rimBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.1856, 0.0016, 6, 64),
    new THREE.MeshStandardMaterial({ color: 0xe6c6a4, roughness: 0.42, metalness: 0, envMapIntensity: 0.35 })
  )
  rimBand.rotation.x = Math.PI / 2
  rimBand.position.y = 0.0455
  group.add(rimBand)

  return group
}

module.exports = { buildTurntable }

// 圆角矩形挤出片（抽屉面板用）
function roundedPanel(w, h, r, depth, bevel) {
  const s = new THREE.Shape()
  const hw = w / 2, hh = h / 2
  s.moveTo(-hw + r, -hh)
  s.lineTo(hw - r, -hh)
  s.quadraticCurveTo(hw, -hh, hw, -hh + r)
  s.lineTo(hw, hh - r)
  s.quadraticCurveTo(hw, hh, hw - r, hh)
  s.lineTo(-hw + r, hh)
  s.quadraticCurveTo(-hw, hh, -hw, hh - r)
  s.lineTo(-hw, -hh + r)
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh)
  return new THREE.ExtrudeGeometry(s, {
    depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6
  })
}

// 台面下三组抽屉：深色外框 + 木纹内芯（6mm 暗缝）+ 铜色杯形拉手
function buildDrawerSet(woodTex) {
  const group = new THREE.Group()
  group.name = 'drawer-overlay'

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x6e2c0b, roughness: 0.62, metalness: 0, envMapIntensity: 0.30 })
  const innerMat = new THREE.MeshStandardMaterial({
    color: 0x964317, map: woodTex || null, roughness: 0.58, metalness: 0, envMapIntensity: 0.25
  })
  const copper = new THREE.MeshStandardMaterial({ color: 0xb26a3a, roughness: 0.30, metalness: 0.85, envMapIntensity: 0.45 })
  const screwMat = new THREE.MeshStandardMaterial({ color: 0x8a4a24, roughness: 0.35, metalness: 0.8, envMapIntensity: 0.40 })

  for (const cx of [-0.72, 0, 0.72]) {
    const frame = new THREE.Mesh(roundedPanel(0.676, 0.154, 0.014, 0.012, 0.0022), frameMat)
    frame.position.set(cx, 0.734, 0.552)
    group.add(frame)

    const inner = new THREE.Mesh(roundedPanel(0.646, 0.130, 0.010, 0.006, 0.0015), innerMat)
    inner.position.set(cx, 0.734, 0.556)
    group.add(inner)

    // 杯形拉手：半环 + 穹面
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0065, 8, 20, Math.PI), copper)
    cup.rotation.x = -Math.PI / 2
    cup.position.set(cx, 0.752, 0.568)
    group.add(cup)

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), copper)
    dome.scale.set(1, 0.26, 0.5)
    dome.rotation.x = Math.PI / 2
    dome.position.set(cx, 0.752, 0.566)
    group.add(dome)

    for (const dx of [-0.052, 0.052]) {
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.002, 10), screwMat)
      screw.rotation.x = Math.PI / 2
      screw.position.set(cx + dx, 0.762, 0.573)
      group.add(screw)
    }
  }
  return group
}

// ---- 原料外壳：低模 + 贴图 + 盒式 UV ----

function dataTex(sample) {
  const s = 128
  const px = new Uint8Array(s * s * 4)
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const c = sample(x, y, s)
      const k = (y * s + x) * 4
      px[k] = Math.max(0, Math.min(255, c[0]))
      px[k + 1] = Math.max(0, Math.min(255, c[1]))
      px[k + 2] = Math.max(0, Math.min(255, c[2]))
      px[k + 3] = 255
    }
  }
  const t = new THREE.DataTexture(px, s, s, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

function kraftTex() {
  return dataTex((x, y, s) => {
    const u = x / (s - 1), v = y / (s - 1)
    const fib = Math.sin(x * 1.7 + y * .9) * 2.4 + Math.sin(x * .31 - y * .7) * 1.6
    let d = 0
    if (Math.abs(u - .06) < .012 || Math.abs(u - .94) < .012) d -= 13
    if (Math.abs(u - .5) < .010) d -= 9
    if (Math.abs((x - y * .55) - 30) < 1.2) d -= 6
    if (v > .93) d -= 10
    const b = 176 + fib + d
    return [b, b * .78, b * .52]
  })
}

function cartonTex() {
  return dataTex((x, y, s) => {
    const u = x / (s - 1), v = y / (s - 1)
    const fib = Math.sin(x * 2.1 + y * 1.3) * 1.6
    const wave = Math.sin(u * Math.PI * 8) * .012
    if (v > .13 + wave && v < .32 + wave) {
      const b = 150 + fib
      return [b, 176 + fib, 196 + fib]
    }
    const b = 242 + fib
    return [b, b - 5, b - 18]
  })
}

function glassTex() {
  return dataTex((x, y, s) => {
    const u = x / (s - 1)
    const streak = Math.sin(u * Math.PI * 3) * 9
    const b = 235 + streak
    return [b, b - 7, b - 25]
  })
}

// 按主法线做盒式投影，避免 x*6 兜底拉伸
function boxProjectUV(geo, w, h, d) {
  const p = geo.attributes.position, n = geo.attributes.normal
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i))
    let u, v
    if (nx >= ny && nx >= nz) { u = (p.getZ(i) + d / 2) / d; v = (p.getY(i) + h / 2) / h }
    else if (ny >= nz) { u = (p.getX(i) + w / 2) / w; v = (p.getZ(i) + d / 2) / d }
    else { u = (p.getX(i) + w / 2) / w; v = (p.getY(i) + h / 2) / h }
    uv[i * 2] = u; uv[i * 2 + 1] = v
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

function roundRectShape(w, h, r) {
  const s = new THREE.Shape()
  const hw = w / 2, hh = h / 2
  s.moveTo(-hw + r, -hh)
  s.lineTo(hw - r, -hh); s.quadraticCurveTo(hw, -hh, hw, -hh + r)
  s.lineTo(hw, hh - r); s.quadraticCurveTo(hw, hh, hw - r, hh)
  s.lineTo(-hw + r, hh); s.quadraticCurveTo(-hw, hh, -hw, hh - r)
  s.lineTo(-hw, -hh + r); s.quadraticCurveTo(-hw, -hh, -hw + r, -hh)
  return s
}

// 纸袋：风琴折侧角 + 顶部两片折口 + 牛皮纸贴图
function buildPaperBag() {
  const group = new THREE.Group()
  group.name = 'flour_shell'
  const tex = kraftTex()
  const mat = new THREE.MeshStandardMaterial({
    name: 'kraft_paper', color: 0xffffff, map: tex,
    roughness: .84, metalness: 0, envMapIntensity: .25
  })
  const hw = .0387, hd = .0264
  const s = new THREE.Shape()
  s.moveTo(-.033, hd); s.lineTo(.033, hd)
  s.quadraticCurveTo(hw, hd, hw, hd - .0033)
  s.lineTo(hw, .0105); s.lineTo(.0322, 0); s.lineTo(hw, -.0105)
  s.lineTo(hw, -(hd - .0033)); s.quadraticCurveTo(hw, -hd, .033, -hd)
  s.lineTo(-.033, -hd); s.quadraticCurveTo(-hw, -hd, -hw, -(hd - .0033))
  s.lineTo(-hw, -.0105); s.lineTo(-.0322, 0); s.lineTo(-hw, .0105)
  s.lineTo(-hw, hd - .0033); s.quadraticCurveTo(-hw, hd, -.033, hd)
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: .130, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelSegments: 2, steps: 1, curveSegments: 4
  })
  geo.rotateX(-Math.PI / 2)
  boxProjectUV(geo, .0774, .130, .0528)
  const body = new THREE.Mesh(geo, mat)
  body.name = 'paper_bag'
  group.add(body)

  // 顶部两片折口
  for (const [dy, ang] of [[.1265, .05], [.129, -.05]]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(.070, .0025, .046), mat)
    flap.position.set(0, dy, 0)
    flap.rotation.x = ang
    group.add(flap)
  }
  return group
}

// 折顶奶盒：圆角方柱 + 山墙顶 + 屋脊封条 + 蓝盖
function buildMilkCarton() {
  const group = new THREE.Group()
  group.name = 'milk_shell'
  const tex = cartonTex()
  const mat = new THREE.MeshStandardMaterial({
    name: 'ivory_glaze', color: 0xffffff, map: tex,
    roughness: .74, metalness: 0, envMapIntensity: .30
  })

  const bodyGeo = new THREE.ExtrudeGeometry(roundRectShape(.052, .052, .0035), {
    depth: .080, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelSegments: 2, curveSegments: 4
  })
  bodyGeo.rotateX(-Math.PI / 2)
  boxProjectUV(bodyGeo, .052, .080, .052)
  const body = new THREE.Mesh(bodyGeo, mat)
  body.name = 'milk_body'
  group.add(body)

  // 山墙顶
  const gableShape = new THREE.Shape()
  gableShape.moveTo(-.026, .080); gableShape.lineTo(.026, .080); gableShape.lineTo(0, .120); gableShape.lineTo(-.026, .080)
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: .052, bevelEnabled: true, bevelThickness: .001, bevelSize: .001, bevelSegments: 1, steps: 1
  })
  gableGeo.translate(0, 0, -.026)
  const gable = new THREE.Mesh(gableGeo, mat)
  group.add(gable)

  // 屋脊封条
  const seal = new THREE.Mesh(new THREE.BoxGeometry(.0025, .006, .050), mat)
  seal.position.set(0, .122, 0)
  group.add(seal)

  // 蓝盖
  const capMat = new THREE.MeshStandardMaterial({ color: 0x2f6fb2, roughness: .42, metalness: 0, envMapIntensity: .35 })
  const cap = new THREE.Group()
  const capBody = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .008, 16), capMat)
  capBody.position.y = .124
  const capRing = new THREE.Mesh(new THREE.TorusGeometry(.0095, .0012, 6, 16), capMat)
  capRing.rotation.x = Math.PI / 2
  capRing.position.y = .1205
  cap.add(capBody, capRing)
  group.add(cap)
  group.userData.cap = cap
  return group
}

// 油瓶：Lathe 肩颈 + 瓶颈环 + 金盖 + 底环
function buildOilBottle() {
  const group = new THREE.Group()
  group.name = 'oil_shell'
  const tex = glassTex()
  const mat = new THREE.MeshStandardMaterial({
    name: 'bottle_glass', color: 0xffffff, map: tex,
    transparent: true, opacity: .30, roughness: .20, metalness: 0,
    depthWrite: false, side: THREE.DoubleSide, envMapIntensity: .55
  })
  const profile = [
    [0, 0], [.024, 0], [.027, .003], [.028, .010], [.028, .072],
    [.026, .081], [.020, .088], [.014, .095], [.012, .104],
    [.012, .116], [.013, .122]
  ].map(p => new THREE.Vector2(p[0], p[1]))
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 20), mat)
  body.name = 'oil_body'
  group.add(body)

  const neck = new THREE.Mesh(new THREE.TorusGeometry(.0125, .0015, 6, 24), mat)
  neck.rotation.x = Math.PI / 2
  neck.position.y = .108
  group.add(neck)

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xc5a14f, roughness: .34, metalness: .55, envMapIntensity: .45 })
  const cap = new THREE.Group()
  const capBody = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .012, 16), goldMat)
  capBody.position.y = .116
  const capRing = new THREE.Mesh(new THREE.TorusGeometry(.013, .0012, 6, 16), goldMat)
  capRing.rotation.x = Math.PI / 2
  capRing.position.y = .1105
  cap.add(capBody, capRing)
  group.add(cap)
  group.userData.cap = cap

  const bottomRing = new THREE.Mesh(new THREE.TorusGeometry(.026, .0012, 4, 24), mat)
  bottomRing.rotation.x = Math.PI / 2
  bottomRing.position.y = .017
  group.add(bottomRing)
  return group
}

// 蛋托：圆角底板 + 4 个凹坑 + 孔沿 + 分隔脊（底面 y=0，不再下沉）
function buildEggTray() {
  const group = new THREE.Group()
  group.name = 'egg_tray'
  const tex = kraftTex()
  const mat = new THREE.MeshStandardMaterial({
    name: 'kraft_paper', color: 0xffffff, map: tex,
    roughness: .86, metalness: 0, envMapIntensity: .20, side: THREE.DoubleSide
  })

  const baseGeo = new THREE.ExtrudeGeometry(roundRectShape(.176, .057, .008), {
    depth: .009, bevelEnabled: true, bevelThickness: .0012, bevelSize: .0012, bevelSegments: 2, curveSegments: 6
  })
  baseGeo.rotateX(-Math.PI / 2)
  boxProjectUV(baseGeo, .176, .009, .057)
  group.add(new THREE.Mesh(baseGeo, mat))

  for (const x of [-.06, -.02, .02, .06]) {
    const pit = new THREE.Mesh(new THREE.SphereGeometry(.0165, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat)
    pit.scale.y = .35
    pit.position.set(x, .009, 0)
    group.add(pit)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(.0165, .0022, 6, 18), mat)
    rim.rotation.x = Math.PI / 2
    rim.position.set(x, .009, 0)
    group.add(rim)
  }
  for (const x of [-.04, 0, .04]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(.002, .004, .050), mat)
    ridge.position.set(x, .011, 0)
    group.add(ridge)
  }
  return group
}

const PACKAGE_BUILDERS = {
  flour: buildPaperBag,
  milk: buildMilkCarton,
  oil: buildOilBottle
}

function buildPackage(name) {
  const make = PACKAGE_BUILDERS[name]
  return make ? make() : null
}

module.exports = { buildTurntable, buildDrawerSet, buildPackage, buildEggTray }
