/**
 * 房间扩大 + 重绘图集 任务审核脚本
 * 用法：node build/audit-room-expand.cjs
 * 输出每项 PASS/FAIL，退出码 0 = 全部通过
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const ROOT = 'D:/软件/workb缓存/微信小程序'
const K = path.join(ROOT, 'miniprogram/pages/kitchen')
const IMG = path.join(K, 'images')

const rows = []
const pass = (name, detail = '') => rows.push({ ok: true, name, detail })
const fail = (name, detail) => rows.push({ ok: false, name, detail })

function read(p) {
  return fs.readFileSync(p, 'utf8')
}
function has(file, pattern, required = true) {
  const p = path.join(K, file)
  if (!fs.existsSync(p)) return fail(`${file} 存在`, '文件缺失')
  const src = read(p)
  const ok = required ? src.includes(pattern) : !src.includes(pattern)
  return ok ? pass(`${file} 含 ${pattern}`) : fail(`${file} 含 ${pattern}`, '未找到')
}

// ---------- A 资源文件 ----------
const v3 = path.join(IMG, 'bakery-walls-v3.webp')
const v2 = path.join(IMG, 'bakery-walls-v2.jpg')
const plantPng = path.join(IMG, 'reference-plant.png')
const plantWebp = path.join(IMG, 'reference-plant.webp')
const art = path.join(IMG, 'bakery-art.jpg')

fs.existsSync(v3) ? pass('图集 bakery-walls-v3.webp 存在') : fail('图集 bakery-walls-v3.webp 存在', '缺失')
!fs.existsSync(v2) ? pass('旧图集 v2 已删除') : fail('旧图集 v2 已删除', '仍存在')
!fs.existsSync(plantPng) ? pass('reference-plant.png 已删除') : fail('reference-plant.png 已删除', '仍存在')
fs.existsSync(plantWebp) ? pass('reference-plant.webp 存在') : fail('reference-plant.webp 存在', '缺失')

if (fs.existsSync(v3)) {
  const kb = Math.round(fs.statSync(v3).size / 1024)
  kb <= 330 ? pass(`图集体积 ${kb}KB ≤ 330KB`) : fail(`图集体积 ${kb}KB`, '超过 330KB')
}
if (fs.existsSync(art)) {
  const kb = Math.round(fs.statSync(art).size / 1024)
  kb <= 140 ? pass(`bakery-art ${kb}KB ≤ 140KB`) : fail(`bakery-art ${kb}KB`, '未压缩')
}

// 图集尺寸用 Python 读
try {
  const py = 'C:/Users/ZMH/.workbuddy/binaries/python/envs/default/Scripts/python.exe'
  const out = execSync(
    `"${py}" -c "from PIL import Image;im=Image.open(r'${v3.replace(/\\/g, '/')}');print(im.size[0],im.size[1])"`,
    { encoding: 'utf8' }
  ).trim()
  out === '2048 1024' ? pass(`图集尺寸 ${out}`) : fail(`图集尺寸 ${out}`, '应为 2048 1024')
} catch (e) {
  fail('图集尺寸检查', e.message.slice(0, 80))
}

// ---------- B 代码关键值 ----------
has('core/painted-walls.js', 'face % 2 * 1024')
has('core/painted-walls.js', '/ 1024 - .5')
has('core/painted-walls.js', '/ 2048')
has('core/painted-walls.js', '1024 / 768')
has('core/bakery-room.js', '5.2')
has('core/bakery-room.js', '4.6')
has('core/bakery-room.js', '2.85')
has('core/bakery-room.js', 'tile.repeat.set(7,6)')
has('core/bakery-room.js', 'ceiling.repeat.set(2,7)')
has('core/scene-kitchen.js', 'Fog(0x2b1d16, 5, 13)')
has('core/render-style.js', '2.335,.004,-1.243')

// 冰箱坐标出现两次（assets + fallback）
try {
  const dec = read(path.join(K, 'core/scene-decor.js'))
  const n = (dec.match(/2\.335/g) || []).length
  n >= 3 ? pass(`scene-decor 冰箱/视角坐标 ${n} 处`) : fail('scene-decor 冰箱坐标', `只找到 ${n} 处，应为 3`)
  dec.includes('-0.45') ? pass('scene-decor 旋转 -0.45') : fail('scene-decor 旋转 -0.45', '未找到')
} catch (e) {
  fail('scene-decor 检查', e.message.slice(0, 60))
}

// 图集路径
try {
  const kit = read(path.join(K, 'kitchen.js'))
  kit.includes('bakery-walls-v3.webp') ? pass('kitchen.js 指向 v3') : fail('kitchen.js 指向 v3', '仍是旧路径')
  const pv = read(path.join(K, 'preview.js'))
  pv.includes('bakery-walls-v3.webp') ? pass('preview.js 指向 v3') : fail('preview.js 指向 v3', '仍是旧路径')
  const pd = read(path.join(K, 'core/plant-decor.js'))
  pd.includes('reference-plant.webp') ? pass('plant-decor 指向 webp') : fail('plant-decor 指向 webp', '仍是 png')
} catch (e) {
  fail('图集路径检查', e.message.slice(0, 60))
}

// ---------- C 语法 ----------
const files = [
  'core/painted-walls.js', 'core/bakery-room.js', 'core/scene-kitchen.js',
  'core/scene-decor.js', 'core/render-style.js', 'core/plant-decor.js',
  'kitchen.js', 'preview.js'
]
for (const f of files) {
  try {
    execSync(`node --check "${path.join(K, f)}"`, { stdio: 'pipe' })
    pass(`语法 ${f}`)
  } catch (e) {
    fail(`语法 ${f}`, '有语法错误')
  }
}

// ---------- D 包体 ----------
try {
  let total = 0
  const walk = d => {
    for (const f of fs.readdirSync(d)) {
      const p = path.join(d, f)
      const st = fs.statSync(p)
      st.isDirectory() ? walk(p) : (total += st.size)
    }
  }
  walk(K)
  const kb = Math.round(total / 1024)
  kb < 2048 ? pass(`厨房分包 ${kb}KB < 2048KB`) : fail(`厨房分包 ${kb}KB`, '超出微信 2MB 上限')
} catch (e) {
  fail('包体统计', e.message.slice(0, 60))
}

// ---------- E 范围控制：只允许预期文件被改 ----------
try {
  const status = execSync('git status --short', { cwd: ROOT, encoding: 'utf8' })
  const allowed = [
    'core/painted-walls.js', 'core/bakery-room.js', 'core/scene-kitchen.js',
    'core/scene-decor.js', 'core/render-style.js', 'core/plant-decor.js',
    'core/kitchen-assets.js', 'core/light-patch.js',
    'kitchen.js', 'preview.js',
    'images/bakery-walls', 'images/reference-plant', 'images/bakery-art',
    'images/bakery-walls-v2'
  ]
  const touched = status.split('\n').filter(Boolean)
    .filter(l => l.includes('pages/kitchen') || l.includes('miniprogram/'))
  const outside = touched.filter(l => !allowed.some(a => l.includes(a)))
  outside.length === 0
    ? pass('改动范围：只动了预期文件')
    : fail('改动范围越界', outside.slice(0, 5).join(' | '))
} catch (e) {
  fail('git status 检查', e.message.slice(0, 60))
}

// ---------- 输出 ----------
const failed = rows.filter(r => !r.ok)
console.log('\n=== 审核结果 ===')
for (const r of rows) {
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  -> ' + r.detail : ''}`)
}
console.log(`\n通过 ${rows.length - failed.length} / ${rows.length}`)
if (failed.length) {
  console.log('未通过项：')
  failed.forEach(r => console.log('  - ' + r.name + (r.detail ? ': ' + r.detail : '')))
}
process.exit(failed.length ? 1 : 0)
