require('./cloud-build.cjs')
const fs=require('fs')
const dst='build/cloud-check/cloudfunctions/cakeSaveTest'
fs.mkdirSync(dst+'/core',{recursive:true})
for(const f of ['service','rules','core/catalog','core/storage','core/recipe','core/decor-positions','core/orders','core/scoring'])fs.copyFileSync('build/cloud-test/'+f+'.js',dst+'/'+f+'.js')
fs.copyFileSync('cloud/wx-server.js',dst+'/index.js')
fs.writeFileSync(dst+'/package.json',JSON.stringify({name:'cake-save-test',version:'1.0.0',main:'index.js',dependencies:{'wx-server-sdk':'4.0.2'}}))

