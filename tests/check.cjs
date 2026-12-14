const fs=require('node:fs'),p=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm')
const crypto=require('node:crypto')
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const game=p.resolve('game'),file=f=>p.join(game,f)
const cfg=JSON.parse(fs.readFileSync('project.config.json'))
assert.equal(cfg.compileType,'game')
assert(cfg.appid)
assert.equal(cfg.miniprogramRoot,'game/')
const sub=JSON.parse(fs.readFileSync(file('game.json'))).subpackages[0]
assert.equal(sub.name,'storeImages')
assert(fs.existsSync(file(sub.root+'game.js')))
const formats=JSON.parse(fs.readFileSync('assets/formats.json'))
const list=fs.readdirSync(game,{recursive:true}).filter(f=>fs.statSync(file(f)).isFile())
const js=list.filter(f=>f.endsWith('.js'))
const content=js.map(f=>{
  const code=fs.readFileSync(file(f),'utf8')
  new vm.Script(code,{filename:f})
  for(const [,rel] of code.matchAll(/require\(['"](\.[^'"]+)['"]\)/g))assert(fs.existsSync(p.resolve(p.dirname(file(f)),rel)),f+' '+rel)
  return code
}).join('\n')
// glTF 解析器内建格式识别正则仍支持 webp，但游戏资源和实际文件路径不能用该后缀。
assert(!list.some(f=>f.endsWith('.webp')))
assert(!/[a-z0-9_-]\.webp|appsecret|wx\.request\(|uploadFile\(|USER_DATA_PATH|storage_\d+_|BEGIN PRIVATE KEY/i.test(content))
for(const row of Object.values(formats)){
 assert(fs.existsSync(file('pages/kitchen/images/'+row.target)),row.target)
 assert(content.includes(row.target),'未引用 '+row.target)
}
for(const product of require('../game/core/catalog.js').CATALOG)assert(fs.existsSync(file(product.image)),product.image)
const diffs={}
for(const lab of process.argv.slice(2)){
 assert(/^[a-z0-9-]+$/.test(lab),'无效比对标记')
 const preview=p.join('build','preview-'+lab+'-manifest.json')
 const qa=p.join('build','qa-'+lab,'hash.json')
 assert(!(fs.existsSync(preview)&&fs.existsSync(qa)),'预览与模拟器标记冲突 '+lab)
 const prior=JSON.parse(fs.readFileSync(fs.existsSync(preview)?preview:qa))
 diffs[lab]=list.filter(f=>prior[f]!==hash(fs.readFileSync(file(f))))
 diffs[lab].push(...Object.keys(prior).filter(f=>!list.includes(f)))
}
console.log(JSON.stringify({files:list.length,scripts:js.length,formats:Object.keys(formats).length,diffs}))
assert(Object.values(diffs).every(a=>a.length===0),'比对版本不一致')
