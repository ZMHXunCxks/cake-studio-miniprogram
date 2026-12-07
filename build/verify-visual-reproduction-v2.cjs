const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Jimp = require('jimp')
const root=path.resolve(__dirname,'..')
const work='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/assets/visual-reproduction-v2'
async function main(){
 const manifest=JSON.parse(fs.readFileSync(path.join(work,'asset-manifest.json')))
 const {CATALOG}=require('../miniprogram/core/catalog.js')
 const source=await Jimp.read(path.join(work,'references/shop-concept.png'))
 let count=0
 for(const key of ['chocolate','jam','kiwi','banana']){
  const product=CATALOG.find(i=>i.key===key)
  const entry=manifest.items.find(i=>i.key===key)
  const current=await Jimp.read(path.join(root,'miniprogram',product.image))
  const expected=source.clone().crop(...entry.cropRect)
  assert.equal(current.bitmap.width,expected.bitmap.width,key+': 必须显示原图裁片，不能继续引用旧模型图')
  assert.equal(current.bitmap.height,expected.bitmap.height)
  assert.ok(current.bitmap.data.equals(expected.bitmap.data),key+': 裁片像素必须与原图一致');count++
 }
 const protectedFiles=manifest.items.filter(i=>i.sourceKind==='existingProtected')
 const sha=require('node:crypto')
 for(const item of protectedFiles){assert.equal(sha.createHash('sha256').update(fs.readFileSync(item.outputPath)).digest('hex'),item.outputSha256,item.key+': 原画芯不可更改');count++}
 for(const item of CATALOG)assert.ok(fs.existsSync(path.join(root,'miniprogram',item.image)),item.key+': 缺图')
 console.log(JSON.stringify({checks:count,catalog:CATALOG.length,originalCrops:4,protectedArt:protectedFiles.length,visualAcceptance:'pending: 本检查不替代真实页面对照'},null,2))
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
