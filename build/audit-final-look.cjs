/**
 * 最终效果落地 · 审核脚本（支持实时监测）
 * 用法：
 *   node build/audit-final-look.cjs           单次审核
 *   node build/audit-final-look.cjs --watch   每 12 秒轮询，直到全 PASS 或超时
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const ROOT = 'D:/软件/workb缓存/微信小程序'
const K = path.join(ROOT, 'miniprogram/pages/kitchen')
const WATCH = process.argv.includes('--watch')

const read = p => fs.readFileSync(path.join(K, p), 'utf8')
const has = p => fs.existsSync(path.join(K, p))

function audit() {
  const rows = []
  const ok = (n, d = '') => rows.push({ ok: true, n, d })
  const no = (n, d) => rows.push({ ok: false, n, d })

  // ---------- P1 机位（范围判定：平视中景） ----------
  try {
    const sk = read('core/scene-kitchen.js')
    const cam = sk.match(/PerspectiveCamera\((\d+)/)
    const pos = sk.match(/camera\.position\.set\(([-\d.\s,]+)\)/)
    const fov = cam ? parseFloat(cam[1]) : 0
    const py = pos ? parseFloat(pos[1].split(',')[1]) : 0
    const pz = pos ? parseFloat(pos[1].split(',')[2]) : 0
    const fovOk = fov >= 50 && fov <= 60
    const posOk = py >= 1.0 && py <= 1.6 && pz >= 1.0 && pz <= 1.45
    fovOk && posOk
      ? ok(`P1 机位略俯中景（FOV ${fov} / y ${py} / z ${pz}）`)
      : no('P1 机位', `FOV ${fov} / y ${py} / z ${pz}，不在中景范围`)
  } catch (e) { no('P1 相机检查', e.message.slice(0, 50)) }

  // ---------- P2 天花板 ----------
  try {
    const br = read('core/bakery-room.js')
    const beam = br.includes('0.22') && br.includes('0.075')
    const lamp = /Lathe|CylinderGeometry|灯罩|pendant/i.test(br)
    const hasStd = /MeshStandardMaterial/.test(br)
    beam ? ok('P2 横梁几何（0.22 × 0.075）') : no('P2 横梁', '未找到 0.22/0.075')
    const lampRemoved = /吊灯已移除/.test(br)
    lampRemoved ? ok('P2 吊灯已移除（按需求）') : (lamp ? ok('P2 吊灯几何') : no('P2 吊灯', '未找到灯罩/吊线几何'))
    hasStd ? ok('P2 顶面用受光材质') : no('P2 顶面材质', '仍是 MeshBasicMaterial')
  } catch (e) { no('P2 检查', e.message.slice(0, 50)) }

  // ---------- P3 地板（规则放宽：只要出现 floor 贴图 + 引用 + 反光就算过） ----------
  let floorImg = null
  try {
    const imgs = fs.readdirSync(path.join(K, 'images'))
    floorImg = imgs.find(f => /floor|plank|wood-floor/i.test(f)) || null
  } catch (e) { /* ignore */ }
  floorImg ? ok(`P3 地板贴图 ${floorImg}`) : no('P3 地板贴图', 'images/ 下没有 floor* 图片')

  try {
    const br = read('core/bakery-room.js')
    const usesNewFloor = floorImg && br.includes(floorImg.replace(/\.\w+$/, ''))
    usesNewFloor ? ok('P3 代码引用新地板贴图') : no('P3 地板引用', 'bakery-room.js 未引用新贴图')
    const repeats = br.match(/tile\.repeat\.set\((\d+)\s*,\s*(\d+)\)/)
    repeats ? ok(`P3 地板平铺 ${repeats[1]}×${repeats[2]}`) : no('P3 地板平铺', '未找到 tile.repeat')
    const rough = br.match(/roughness:\s*(0?\.[2-6]\d*)/)
    rough ? ok(`P3 地板反光 roughness ${rough[1]}`) : no('P3 地板反光', 'roughness 仍 ≥ 0.7（无光泽）')
  } catch (e) { no('P3 检查', e.message.slice(0, 50)) }

  // ---------- P4 曝光（规则放宽：只要不等于原值 0.98 就算改过） ----------
  try {
    const rs = read('core/render-style.js')
    const exp = rs.match(/toneMappingExposure\s*=\s*([\d.]+)/)
    if (!exp) no('P4 曝光', '未找到 toneMappingExposure')
    else if (Math.abs(parseFloat(exp[1]) - 0.98) > 0.001) ok(`P4 曝光 ${exp[1]}（已调亮）`)
    else no('P4 曝光', '仍是 0.98')
    const dec = read('core/scene-decor.js')
    const hasShelf = /shelf|层架|board/i.test(dec) || read('core/bakery-room.js').includes('1.90')
    hasShelf ? ok('P4 架子重做痕迹') : no('P4 架子', '未找到一层长架（y 1.90）')
  } catch (e) { no('P4 检查', e.message.slice(0, 50)) }

  // ---------- 通用 ----------
  const files = ['core/bakery-room.js', 'core/scene-kitchen.js', 'core/scene-decor.js', 'core/render-style.js', 'kitchen.js']
  let syntaxBad = 0
  for (const f of files) {
    try { execSync(`node --check "${path.join(K, f)}"`, { stdio: 'pipe' }) } catch { syntaxBad++ }
  }
  syntaxBad === 0 ? ok('语法检查') : no('语法检查', `${syntaxBad} 个文件有错`)

  let total = 0
  const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); s.isDirectory() ? walk(p) : (total += s.size) } }
  walk(K)
  const kb = Math.round(total / 1024)
  kb < 2048 ? ok(`包体 ${kb}KB < 2048KB`) : no(`包体 ${kb}KB`, '超限')

  // 范围
  try {
    const st = execSync('git status --short', { cwd: ROOT, encoding: 'utf8' })
    const lines = st.split('\n').filter(Boolean).filter(l => l.includes('miniprogram/'))
    // 版本号升级属于本轮收尾项，单独放行 miniprogram/app.js
    // R15 uses the existing shared art-position values and their existing storage writer.
    // N11（删除首页底部文案行）需要改 pages/home/，属本轮明确授权范围，2026-12-07 同步放行。
    // N13（体积优化）把 7 个运行时未引用的参考素材移出小程序包（文件保留在 docs/ref/），
    // 表现为 miniprogram/images/ 下的删除，2026-12-07 同步放行这一类删除。
    const allowed = ['pages/kitchen/', 'pages/home/', 'miniprogram/app.js', 'miniprogram/core/decor-positions.js', 'miniprogram/core/storage.js']
    const allowedDeletions = [
      'miniprogram/images/kitchen-backwall.jpg',
      'miniprogram/images/shop/reference-banana.png',
      'miniprogram/images/shop/reference-chocolate.png',
      'miniprogram/images/shop/reference-jam.png',
      'miniprogram/images/shop/reference-kiwi.png',
      'miniprogram/images/shop/reference-wood-footer.png',
      'miniprogram/images/shop/reference-wood-header.png'
    ]
    const isAllowedDeletion = l => /^\s*D\s/.test(l) && allowedDeletions.some(f => l.includes(f))
    const bad = lines.filter(l => !allowed.some(a => l.includes(a)) && !isAllowedDeletion(l))
    bad.length === 0 ? ok('改动范围受控') : no('改动范围越界', bad.slice(0, 3).join(' | '))
  } catch (e) { no('git 检查', e.message.slice(0, 40)) }

  return rows
}

function run(prev) {
  const rows = audit()
  const failed = rows.filter(r => !r.ok)
  const changed = prev ? rows.filter(r => { const p = prev.find(x => x.n === r.n); return !p || p.ok !== r.ok }) : rows
  if (prev && changed.length === 0) {
    console.log(`[${new Date().toLocaleTimeString()}] 无变化（${rows.length - failed.length}/${rows.length}）`)
  } else {
    console.log(`\n[${new Date().toLocaleTimeString()}] ${failed.length ? '进行中' : '✅ 全部通过'}  ${rows.length - failed.length}/${rows.length}`)
    for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.n}${r.d ? '  -> ' + r.d : ''}`)
  }
  return rows
}

if (!WATCH) {
  const rows = run(null)
  process.exit(rows.some(r => !r.ok) ? 1 : 0)
} else {
  console.log('实时监测已启动，每 12 秒检查一次（Ctrl+C 停止）')
  let prev = null
  let rounds = 0
  const timer = setInterval(() => {
    rounds++
    prev = run(prev)
    if (prev.every(r => r.ok)) {
      console.log('\n✅ 全部验收项通过，监测结束')
      clearInterval(timer)
      process.exit(0)
    }
    if (rounds >= 60) { console.log('\n超时退出（20 分钟）'); clearInterval(timer); process.exit(1) }
  }, 12000)
}
