// 复用正式规则，替换本地存储适配器。输出在游戏包之外，不读用户存档。
const fs=require('node:fs'),assert=require('node:assert/strict')
const dst='build/cloud-test'
fs.mkdirSync(dst+'/core',{recursive:true})
for(const name of ['catalog','storage','decor-positions','orders','scoring']){
 let text=fs.readFileSync('game/core/'+name+'.js','utf8')
 if(name==='storage')text=text.replace("const { wx } = require('../runtime/platform.js')","const wx={getStorageSync:()=>null,setStorageSync:()=>{}}")
 assert(!text.includes('runtime/platform'))
 fs.writeFileSync(dst+'/core/'+name+'.js',text)
}
const src=fs.readFileSync('game/pages/kitchen/kitchen.js','utf8')
const constants=['RECIPE','VALID_PHASES'].map(k=>src.match(new RegExp('const '+k+' = \\[([^\\]]+)\\]'))[0])
fs.writeFileSync(dst+'/core/recipe.js',constants.join('\n')+'\nmodule.exports={RECIPE,VALID_PHASES}')
for(const name of ['rules','service'])fs.copyFileSync('cloud/'+name+'.js',dst+'/'+name+'.js')
const palette=require('../game/pages/kitchen/core/cream-style.js').colors
assert.deepEqual(require('../build/cloud-test/rules').creamKeys,new Set(palette.map(c=>c.key)),'云端配色与厨房不一致')

