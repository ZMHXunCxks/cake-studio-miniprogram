// 监控 build/ 中 R5-R9 证据文件的变化，输出状态增量
// 用法: node build/_watch-r5to9.cjs <rounds> <intervalSec>
const fs = require('fs')
const path = require('path')
const dir = path.join(__dirname)
const rounds = Number(process.argv[2] || 10)
const interval = Number(process.argv[3] || 60) * 1000
;(async () => {

const KEYS = [
  'r6-report.json', 'r-size-audit.json', 'r6-c-report.json', 'r6-d-report.json',
  'r7-prompt.txt', 'r7-report.json', 'r7-raw', 'r7-atlas',
  'r8-prompt.txt', 'r8-report.json', 'r8-raw', 'r8-atlas',
  'r9-report.json', 'r9-refactor-report.json'
]
let prev = ''
for (let i = 0; i < rounds; i++) {
  const files = fs.readdirSync(dir).filter(f =>
    /^r[6-9]-/.test(f) || /^r-size/.test(f)
  )
  const sig = files.map(f => f + ':' + Math.floor(fs.statSync(path.join(dir, f)).mtimeMs / 30000)).sort().join('|')
  if (sig !== prev) {
    const ts = new Date().toISOString().slice(11, 19)
    console.log(`[WATCH ${ts}] 变化:`)
    for (const f of files) {
      if (!prev.split('|').some(s => s.startsWith(f + ':')) || prev === '') {
        if (prev !== '') console.log('  NEW/CHG:', f)
      }
    }
    const done = ['r6-report.json', 'r7-report.json', 'r8-report.json', 'r9-report.json'].filter(f => files.includes(f))
    console.log('  报告就绪:', done.join(',') || '无')
    prev = sig
  } else {
    console.log(`[WATCH] round ${i + 1}: 无变化`)
  }
  if (i < rounds - 1) await new Promise(r => setTimeout(r, interval))
}
console.log('WATCH END')
})()
