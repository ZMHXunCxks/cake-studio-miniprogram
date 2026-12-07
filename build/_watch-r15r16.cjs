// 轮询 r12-report / r15-report / r16-bunting-prompt 产出
const fs = require('fs')
const path = require('path')
const dir = __dirname
const targets = ['r12-report.json', 'r15-report.json', 'r16-bunting-prompt-v1.txt']
const found = {}
;(async () => {
  for (let i = 0; i < 80; i++) {
    for (const t of targets) {
      if (!found[t] && fs.existsSync(path.join(dir, t))) {
        found[t] = 1
        console.log(new Date().toISOString().slice(11, 19), 'FOUND:', t)
      }
    }
    if (Object.keys(found).length === targets.length) { console.log('ALL DONE'); break }
    await new Promise(r => setTimeout(r, 30000))
  }
  console.log('poll end', JSON.stringify(found))
})()
