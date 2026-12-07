// N13 重复度统计：按「连续 N 行规范化后完全相同」统计重复块，不改任何文件。
// 用法：node build/n13-duplication.cjs [窗口行数=6]
const fs = require('fs'), path = require('path')
const ROOT = path.join(__dirname, '../miniprogram')
const WINDOW = parseInt(process.argv[2] || '6', 10)

const files = []
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full)
    else if (/\.js$/.test(entry.name)) files.push(full)
  }
}
walk(ROOT)

const normalize = line => line.replace(/\s+/g, ' ').trim()
const blocks = new Map()   // key -> { count, files:Set, sample }
let totalLines = 0, totalWindows = 0

for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split('\n').map(normalize)
  totalLines += lines.length
  for (let i = 0; i + WINDOW <= lines.length; i++) {
    const slice = lines.slice(i, i + WINDOW)
    // 跳过空行、纯括号、单字符行占比高的窗口，避免把格式噪声算成重复
    const meaningful = slice.filter(l => l.length > 3 && !/^[{}\[\]();,]+$/.test(l))
    if (meaningful.length < WINDOW - 1) continue
    totalWindows++
    const key = slice.join('\n')
    const hit = blocks.get(key)
    if (hit) { hit.count++; hit.files.add(path.relative(ROOT, file)) }
    else blocks.set(key, { count: 1, files: new Set([path.relative(ROOT, file)]), sample: slice[0].slice(0, 90) })
  }
}

const dup = [...blocks.entries()].filter(([, v]) => v.count > 1)
const dupLines = dup.reduce((sum, [, v]) => sum + (v.count - 1) * WINDOW, 0)
const crossFile = dup.filter(([, v]) => v.files.size > 1)

console.log(`扫描 ${files.length} 个 JS 文件，共 ${totalLines} 行，窗口 ${WINDOW} 行`)
console.log(`可比窗口 ${totalWindows} 个，其中重复出现的窗口 ${dup.length} 个`)
console.log(`重复冗余行数约 ${dupLines} 行（占 ${(dupLines / totalLines * 100).toFixed(1)}%）`)
console.log(`跨文件重复窗口 ${crossFile.length} 个`)
console.log('--- 重复最多的 12 个窗口 ---')
dup.sort((a, b) => b[1].count - a[1].count).slice(0, 12).forEach(([, v]) => {
  console.log(`x${v.count}  [${[...v.files].join(', ')}]  ${v.sample}`)
})
console.log('--- 跨文件重复前 10 ---')
crossFile.sort((a, b) => b[1].count - a[1].count).slice(0, 10).forEach(([, v]) => {
  console.log(`x${v.count}  [${[...v.files].join(', ')}]  ${v.sample}`)
})
