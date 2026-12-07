// Re-runnable N1 checks. Does not launch preview/upload or change production files.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { spawnSync } = require('child_process')
const Jimp = require('./node_modules/jimp')
const root = path.resolve(__dirname, '..')
const out = path.join(__dirname, 'n1-20261206')
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const report = { checks: [], modifiedSource: [], addedSource: [], removedSource: [], packages: {}, finalPixelComparisons: [] }
function run(name, args, log) {
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
  const output = (r.stdout || '') + (r.stderr || '')
  fs.writeFileSync(path.join(out, log), output)
  report.checks.push({ name, command: 'node ' + args.join(' '), exitCode: r.status, log: 'build/n1-20261206/' + log })
  if (r.status !== 0) process.exitCode = 1
  console.log(name + ': exit ' + r.status)
  if (name === 'audit-final-look') console.log(output.match(/(?:全部通过|进行中).*\d+\/\d+/)?.[0] || output)
  if (name === 'verify-kitchen-regressions') console.log(output.match(/通过 \d+ 项，失败 \d+ 项/)?.[0] || output)
  if (name === 'N1 behavior') console.log(output.match(/# tests \d+[\s\S]*?# fail \d+/)?.[0] || output)
}
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const file = path.join(dir, e.name)
    return e.isDirectory() ? files(file) : [file]
  })
}
;(async () => {
  run('N1 behavior', ['--test', '--test-reporter=tap', 'build/verify-n1-cut-trace.cjs'], 'unit-final.tap')
  run('audit-final-look', ['build/audit-final-look.cjs'], 'audit-final-look.txt')
  run('verify-kitchen-regressions', ['build/verify-kitchen-regressions.cjs'], 'verify-kitchen-regressions.txt')
  const before = JSON.parse(fs.readFileSync(path.join(out, 'source-baseline.json'), 'utf8'))
  const current = Object.fromEntries(files(path.join(root, 'miniprogram')).map(file => [path.relative(root, file).replaceAll('\\', '/'), hash(file)]))
  report.modifiedSource = Object.keys(before).filter(file => current[file] && before[file] !== current[file])
  report.removedSource = Object.keys(before).filter(file => !current[file])
  report.addedSource = Object.keys(current).filter(file => !before[file])
  report.unchangedSourceFiles = Object.keys(before).filter(file => before[file] === current[file]).length
  const allowed = ['miniprogram/pages/kitchen/assembly.js', 'miniprogram/pages/kitchen/core/cut-trace.js']
  report.sourceScopePass = report.removedSource.length === 0 && [...report.modifiedSource, ...report.addedSource].every(file => allowed.includes(file))
  report.protectedFiles = JSON.parse(fs.readFileSync(path.join(out, 'baseline-hashes.json'), 'utf8')).filter(row => !row.Path.endsWith('assembly.js')).map(row => ({ file: row.Path, unchanged: hash(row.Path).toUpperCase() === row.Hash }))
  const all = files(path.join(root, 'miniprogram'))
  for (const [name, list] of [['kitchenLocal', all.filter(file => path.relative(path.join(root, 'miniprogram'), file).replaceAll('\\', '/').startsWith('pages/kitchen/'))], ['mainLocal', all.filter(file => !path.relative(path.join(root, 'miniprogram'), file).replaceAll('\\', '/').startsWith('pages/kitchen/'))]]) {
    const bytes = list.reduce((total, file) => total + fs.statSync(file).size, 0)
    report.packages[name] = { bytes, KiB: bytes / 1024, under2MiB: bytes < 2048 * 1024,
      method: 'Uncompressed local files; this is not a newly uploaded or preview-packed artifact.' }
  }
  report.sourceBytesAdded = fs.statSync(path.join(root, 'miniprogram/pages/kitchen/assembly.js')).size - fs.statSync(path.join(out, 'baseline/assembly.js')).size + fs.statSync(path.join(root, 'miniprogram/pages/kitchen/core/cut-trace.js')).size
  for (const cut of [1, 2]) for (const stage of ['parked', 'finished']) {
    const name = `cut${cut}-${stage}.png`
    const [beforeImage, afterImage] = await Promise.all([Jimp.read(path.join(out, 'before-' + name)), Jimp.read(path.join(out, 'after-' + name))])
    const beforeSize = [beforeImage.bitmap.width, beforeImage.bitmap.height]
    const afterSize = [afterImage.bitmap.width, afterImage.bitmap.height]
    const sameSize = beforeSize[0] === afterSize[0] && beforeSize[1] === afterSize[1]
    let changed = null
    if (sameSize) {
      changed = 0
      for (let i = 0; i < beforeImage.bitmap.data.length; i += 4) if ([0, 1, 2].some(c => beforeImage.bitmap.data[i + c] !== afterImage.bitmap.data[i + c])) changed++
    }
    report.finalPixelComparisons.push({ cut, stage, beforeSize, afterSize, differentPixels: changed,
      comparable: false, note: 'Cross-run canvas resizing/phase layout is not pinned. Pixel equality is not an acceptance claim; final mesh poses are checked separately in n1-live.cjs.' })
  }
  const font = await Jimp.loadFont(Jimp.FONT_SANS_32_BLACK)
  const sheet = new Jimp(1170, 565, '#f1e4ce')
  for (let i = 0; i < 3; i++) {
    const progress = [25, 60, 100][i]
    const image = await Jimp.read(path.join(out, `after-cut1-${progress}.png`))
    image.resize(390, 510)
    sheet.composite(image, i * 390, 55).print(font, i * 390 + 20, 10, `${progress}%`)
  }
  await sheet.writeAsync(path.join(out, 'n1-cut-progress.png'))
  if (!report.sourceScopePass || report.protectedFiles.some(row => !row.unchanged) || Object.values(report.packages).some(row => !row.under2MiB)) process.exitCode = 1
  report.status = process.exitCode ? 'fail' : 'pass'
  fs.writeFileSync(path.join(out, 'checks-summary.json'), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ status: report.status, modifiedSource: report.modifiedSource, addedSource: report.addedSource,
    protectedFilesUnchanged: report.protectedFiles.every(row => row.unchanged), packages: report.packages,
    sourceBytesAdded: report.sourceBytesAdded, finalPixelComparisons: report.finalPixelComparisons }))
})().catch(e => { console.error(e.stack); process.exitCode = 1 })
