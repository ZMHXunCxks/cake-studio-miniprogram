const {execFileSync}=require('node:child_process')
require('node:fs').mkdirSync('build',{recursive:true})
for(const name of ["check","layout","weigh","scroll","contact","interruption","jam","cloud-build","wx-backend","cloud","cloud-device","cloud-matcha","cloud-entry-errors","entry-native","lemon-contract"])execFileSync(process.execPath,['tests/'+name+'.cjs'],{stdio:'inherit'})
console.log('PASS · 15 checks and build steps')
