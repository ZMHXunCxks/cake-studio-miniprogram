const fs = require('fs'), path = require('path'), crypto = require('crypto')
const { spawnSync } = require('child_process')
const Jimp = require('./node_modules/jimp')
const root = path.resolve(__dirname, '..'), out = path.join(__dirname, 'n2-20261206')
const report = { checks: [], source: {}, packages: {} }
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
function run(name, args, log) {
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
  const output = (result.stdout || '') + (result.stderr || '')
  fs.writeFileSync(path.join(out, log), output)
  const counts = output.match(/# tests \d+[\s\S]*?# fail \d+/)?.[0] || output.match(/全部通过.*\d+\/\d+/)?.[0] || output.match(/通过 \d+ 项，失败 \d+ 项/)?.[0]
  report.checks.push({ name, command: 'node ' + args.join(' '), exitCode: result.status, counts, log: 'build/n2-20261206/' + log })
  console.log(name + ': exit ' + result.status + '\n' + (counts || output))
  if (result.status !== 0) process.exitCode = 1
}
function files(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => { const f = path.join(dir, e.name); return e.isDirectory() ? files(f) : [f] }) }
;(async () => {
  run('N2 behavior', ['--test', '--test-reporter=tap', 'build/verify-n2-cookie-crumbs.cjs'], 'unit-final.tap')
  run('N1 protection', ['--test', '--test-reporter=tap', 'build/verify-n1-cut-trace.cjs'], 'n1-protection.tap')
  run('audit-final-look', ['build/audit-final-look.cjs'], 'audit-final-look.txt')
  run('verify-kitchen-regressions', ['build/verify-kitchen-regressions.cjs'], 'verify-kitchen-regressions.txt')
  const baseline = JSON.parse(fs.readFileSync(path.join(out, 'baseline-hashes.json'), 'utf8'))
  const all = files(path.join(root, 'miniprogram'))
  const current = Object.fromEntries(all.map(f => [path.relative(root, f).replaceAll('\\', '/'), sha(f)]))
  for (const file of ['project.config.json', 'build/audit-final-look.cjs', 'build/verify-kitchen-regressions.cjs']) current[file] = sha(path.join(root, file))
  report.source.modified = Object.keys(baseline).filter(f => current[f] && current[f] !== baseline[f])
  report.source.added = Object.keys(current).filter(f => !baseline[f])
  report.source.removed = Object.keys(baseline).filter(f => !current[f])
  report.source.unchanged = Object.keys(baseline).filter(f => current[f] === baseline[f]).length
  const allowed = ['miniprogram/pages/kitchen/assembly.js', 'miniprogram/pages/kitchen/core/fruit-models.js', 'miniprogram/pages/kitchen/core/cookie-crumbs.js', 'miniprogram/pages/kitchen/core/cookie-crumbs-data.js', 'miniprogram/pages/kitchen/images/cookie-crumbs.webp']
  report.source.scopePass = !report.source.removed.length && [...report.source.modified, ...report.source.added].every(f => allowed.includes(f))
  const sliceSection = text => text.slice(text.indexOf('// ---------- 切片 ----------'), text.indexOf('// ---------- 阶段目标 ----------'))
  report.source.N1Unchanged = current['miniprogram/pages/kitchen/core/cut-trace.js'] === baseline['miniprogram/pages/kitchen/core/cut-trace.js'] && sliceSection(fs.readFileSync(path.join(out, 'baseline/assembly.js'), 'utf8')) === sliceSection(fs.readFileSync(path.join(root, 'miniprogram/pages/kitchen/assembly.js'), 'utf8'))
  for (const [name, isKitchen] of [['kitchen', true], ['main', false]]) {
    const bytes = all.filter(f => path.relative(path.join(root, 'miniprogram'), f).replaceAll('\\', '/').startsWith('pages/kitchen/') === isKitchen).reduce((n, f) => n + fs.statSync(f).size, 0)
    report.packages[name] = { bytes, KiB: bytes / 1024, remainingBytes: 2097152 - bytes, under2MiB: bytes < 2097152, method: 'Local uncompressed file total; no upload/preview packing' }
  }
  const texture = path.join(root, 'miniprogram/pages/kitchen/images/cookie-crumbs.webp')
  report.texture = { bytes: fs.statSync(texture).size, under30KiB: fs.statSync(texture).size <= 30720, stagingMatchesInstalled: sha(texture) === sha(path.join(out, 'cookie-crumbs-staging.webp')) }
  const diff = spawnSync('git', ['diff', '--no-index', '--', 'build/n2-20261206/baseline/fruit-models.js', 'miniprogram/pages/kitchen/core/fruit-models.js'], { cwd: root, encoding: 'utf8' })
  fs.writeFileSync(path.join(out, 'n2-only-fruit-models.diff'), diff.stdout || '')
  const assemblyDiff = spawnSync('git', ['diff', '--no-index', '--', 'build/n2-20261206/baseline/assembly.js', 'miniprogram/pages/kitchen/assembly.js'], { cwd: root, encoding: 'utf8' })
  fs.writeFileSync(path.join(out, 'n2-only-assembly.diff'), assemblyDiff.stdout || '')
  const newFiles = report.source.added.filter(f => /\.(js|json)$/.test(f))
  const review = ['# N2 only change package', 'Base: build/n2-20261206/baseline/ (includes accepted N1 and older uncommitted R results)', diff.stdout || '', assemblyDiff.stdout || '', ...newFiles.map(f => '\n## NEW ' + f + '\n' + fs.readFileSync(path.join(root, f), 'utf8'))].join('\n')
  fs.writeFileSync(path.join(out, 'n2-only-review.txt'), review)
  const font = await Jimp.loadFont(Jimp.FONT_SANS_32_BLACK)
  const sheet = new Jimp(780, 1000, '#f1e4ce')
  for (const [row, mode] of [[0, 'close'], [1, 'top']]) for (const [col, stage] of [[0, 'before'], [1, 'after']]) {
    const image = await Jimp.read(path.join(out, `${stage}-kitchen-${mode}.png`))
    image.contain(390, 445)
    sheet.composite(image, col * 390, row * 500 + 55).print(font, col * 390 + 15, row * 500 + 10, `${stage} / ${mode}`)
  }
  await sheet.writeAsync(path.join(out, 'n2-before-after.png'))
  // Pixel-preserving source crop, enlarged for review. Originals remain separate and unmodified.
  const detail = new Jimp(880, 910, '#f1e4ce')
  for (const [row, mode] of [[0, 'close'], [1, 'top']]) for (const [col, stage] of [[0, 'before'], [1, 'after']]) {
    const image = await Jimp.read(path.join(out, `${stage}-kitchen-${mode}.png`))
    image.crop(Math.round(image.bitmap.width / 2 - 110), Math.round(image.bitmap.height / 2 - 100), 220, 200).resize(440, 400, Jimp.RESIZE_NEAREST_NEIGHBOR)
    detail.composite(image, col * 440, row * 455 + 55).print(font, col * 440 + 15, row * 455 + 10, `${stage} / ${mode}`)
  }
  await detail.writeAsync(path.join(out, 'n2-cookie-detail.png'))
  report.status = !process.exitCode && report.source.scopePass && report.source.N1Unchanged && report.texture.under30KiB && report.texture.stagingMatchesInstalled && Object.values(report.packages).every(p => p.under2MiB) ? 'pass' : 'fail'
  if (report.status === 'fail') process.exitCode = 1
  fs.writeFileSync(path.join(out, 'checks-summary.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ status: report.status, source: report.source, texture: report.texture, packages: report.packages }))
})().catch(e => { console.error(e.stack); process.exitCode = 1 })
