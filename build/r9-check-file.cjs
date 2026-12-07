const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),name=process.argv[2]
const allowed=['bakery-room.js','prop-bread-cabinet.js','prop-dessert-cabinet.js','material-kit.js','scene-decor.js']
if(!allowed.includes(name))throw Error('Not an R9 whitelist file: '+name)
const file=path.join(root,'miniprogram/pages/kitchen/core',name)
execFileSync(process.execPath,['--check',file],{cwd:root,stdio:'pipe'})
const output=execFileSync(process.execPath,[path.join(root,'build/verify-kitchen-regressions.cjs')],{cwd:root,encoding:'utf8'})
if(!/通过 40 项，失败 0 项/.test(output))throw Error(output)
const report=path.join(root,'build/r9-per-file-checks.json')
const rows=fs.existsSync(report)?JSON.parse(fs.readFileSync(report,'utf8')):[]
rows.push({file:name,syntaxExitCode:0,regressionPassed:40,regressionFailed:0,output})
fs.writeFileSync(report,JSON.stringify(rows,null,2))
console.log(name+': node --check 通过；回归40/40，失败0')
