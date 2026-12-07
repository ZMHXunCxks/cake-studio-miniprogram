// Deterministic extraction only: existing pixels are copied without resampling.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const Jimp = require('jimp')
const root = path.resolve(__dirname, '..')
const work = 'C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/assets/visual-reproduction-v2'
const sha = data => crypto.createHash('sha256').update(data).digest('hex')
const { CATALOG } = require('../miniprogram/core/catalog.js')
const crops = { chocolate:[46,474,246,237], jam:[46,776,246,237], kiwi:[46,1076,246,235], banana:[46,1374,246,235] }
const objects = [
 ['K01','后墙',[0,392,887,580]], ['K02','窗光与叶影',[0,392,390,580]],
 ['K03','垂落绿植与花盆',[16,392,210,364]], ['K04','上层木架及支撑',[108,519,761,97]],
 ['K05','小陶罐',[626,436,79,85]], ['K06','大陶罐',[715,392,114,130]],
 ['K07','下层木架及支撑',[48,709,821,88]], ['K08','彩糖玻璃罐',[143,586,84,125]],
 ['K09','圆粒玻璃罐',[246,603,81,108]], ['K10','纸袋',[435,590,105,121]],
 ['K11','奶盒',[549,604,75,108]], ['K12','油瓶',[645,617,53,94]],
 ['K13','三枚鸡蛋与蛋托',[712,663,109,49]], ['K14','左侧陶碗',[72,905,140,94]],
 ['K15','秤上陶碗',[239,856,144,92]], ['K16','电子秤',[233,928,158,80]],
 ['K17','烤箱',[564,769,315,232]], ['K18','桌面与前沿',[0,970,887,277]],
 ['K19','木柄刀',[132,1030,54,165]], ['K20','转盘',[294,1024,300,157]],
 ['K21','左抽屉',[40,1246,229,78]], ['K22','中抽屉',[307,1246,287,78]],
 ['K23','右抽屉',[626,1246,229,78]], ['K24','柜体框架',[0,1244,887,80]]
]
async function main() {
 fs.mkdirSync(work,{recursive:true})
 const backup=path.join(work,'baseline')
 if(!fs.existsSync(backup)) {
  fs.mkdirSync(backup)
  for(const dir of ['miniprogram'])fs.cpSync(path.join(root,dir),path.join(backup,dir),{recursive:true})
  for(const file of ['project.config.json','PROJECT_STATE.md','docs/需求与方案.md','docs/厨房商城视觉统一改版开发文档.md']) {
   const dest=path.join(backup,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(root,file),dest)
  }
 }
 const references={}
 for(const key of ['shop','kitchen']) {
  const source=path.join(root,'docs/visuals/home-style-v1.1/'+key+'-concept.png')
  const dest=path.join(work,'references',key+'-concept.png');fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(source,dest)
  references[key]={path:source,sha256:sha(fs.readFileSync(source)),pixelSize:[887,1774]}
 }
 const shop=await Jimp.read(references.shop.path), kitchen=await Jimp.read(references.kitchen.path)
 const manifest={version:'2.1',referenceFiles:references,items:[]}
 for(const item of CATALOG) {
  const protectedArt=/Art$/.test(item.key),rect=crops[item.key]
  let outputPath=path.join(root,'miniprogram',item.image),sourceKind=protectedArt?'existingProtected':rect?'originalCrop':'existingPendingReplacement'
  if(rect){
   outputPath=path.join(root,'miniprogram/images/shop/reference-'+item.key+'.png')
   const crop=shop.clone().crop(...rect);await crop.writeAsync(outputPath)
   const master=path.join(work,'crops',item.key+'.png');fs.mkdirSync(path.dirname(master),{recursive:true});await crop.writeAsync(master)
  }
  manifest.items.push({key:item.key,role:protectedArt?'protectedArtwork':'shopImage',sourceKind,sourcePath:rect?references.shop.path:path.join(backup,'miniprogram',item.image),sourceSha256:rect?references.shop.sha256:sha(fs.readFileSync(outputPath)),outputPath,outputSha256:sha(fs.readFileSync(outputPath)),cropRect:rect||null,pixelSize:rect?rect.slice(2):null,colorSpace:'sRGB',transforms:[],referenceKey:rect?'shop':protectedArt?'protectedOriginal':'missingReference',pairedKey:item.key,reviewStatus:protectedArt?'passed':'candidate',evidencePaths:[],issues:rect?['实际小程序布局与截图尚待验收']:protectedArt?[]:['旧图待替换；不得计入新版视觉通过']})
 }
 const records=[]
 for(const [id,name,rect]of objects){
  const dest=path.join(work,'reference-objects',id+'.png');fs.mkdirSync(path.dirname(dest),{recursive:true});await kitchen.clone().crop(...rect).writeAsync(dest)
  records.push({id,name,referencePath:references.kitchen.path,referenceRect:rect,referenceCrop:dest,visibleCount:id==='K13'?3:1,visibleFeatures:'按 v2.1 第6.5节；矩形为原图定位区域，含遮挡物，不是独立物体蒙版',anchors:[],occlusionRelations:[],appearanceOrigin:'referenceVisible',allowedCompletionRegions:['参考未展示的背面与被遮挡部分'],runtimeAssetPaths:[],referenceState:'weigh/flour/0g',evidencePaths:[],unresolvedDifferences:['尚未完成三维重建与实际截图核对'],status:'pending'})
 }
 records.push({id:'G01',name:'整体构图',referenceRect:[0,392,887,933],referencePath:references.kitchen.path,status:'pending',unresolvedDifferences:['当前厨房与原图构图不同，尚未通过']})
 const cases={version:'2.1',cases:[...CATALOG.map(i=>({id:'shop-'+i.key,page:'shop',state:i.cat,status:'pending',expected:'商品身份与来源正确，原图或补全素材逐项核对',evidence:[]})),...records.map(i=>({id:i.id,page:'kitchen',state:'weigh/flour/0g',status:'pending',expected:'逐物件照图还原',evidence:[]})),...['weigh','separate','yolkMix','whip','foldReady','fold','bake','baking','nozzlePlace','nozzleScrew','slice','fill1Pipe','fill1Spread','fill1Fruit','fill2Pipe','fill2Spread','fill2Fruit','coatPipe','coatSpread','pipe','deco','write','result','preview','artPositions','ios','android'].map(state=>({id:'flow-'+state,page:'kitchen',state,status:'pending',expected:'视觉与真实交互共同通过',evidence:[]}))]}
 const layout={version:'2.1',sourceSize:[887,1774],shop:{navigation:[0,0,887,134],panel:[1,134,885,1601],heading:[42,183,808,62],tabs:[35,274,818,78],hint:[42,379,800,35],cards:[[22,449,843,282],[22,752,843,281],[22,1054,843,278],[22,1351,843,280]],images:crops},kitchen:{scene:[0,392,887,933]},systemRegion:'系统状态区与微信胶囊另行记录，保留全屏截图'}
 for(const [name,obj]of Object.entries({'asset-manifest.json':manifest,'reference-objects.json':records,'acceptance-cases.json':cases,'layout-spec.json':layout}))fs.writeFileSync(path.join(work,name),JSON.stringify(obj,null,2)+'\n')
 // Small unchanged source strip for the visible bottom wood band.
 await shop.clone().crop(0,1736,887,38).writeAsync(path.join(root,'miniprogram/images/shop/reference-wood-footer.png'))
 // Uninterrupted wood at the top-right, no baked title or buttons.
 await shop.clone().crop(595,0,292,133).writeAsync(path.join(root,'miniprogram/images/shop/reference-wood-header.png'))
 console.log(JSON.stringify({work,originalCrops:Object.keys(crops),objects:records.length,acceptanceCases:cases.cases.length,baseline:backup},null,2))
}
main().catch(e=>{console.error(e);process.exitCode=1})
