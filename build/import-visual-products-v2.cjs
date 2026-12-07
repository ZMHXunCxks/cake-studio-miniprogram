const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),Jimp=require('jimp')
const work='C:/Users/ZMH/Documents/ChatGPT/优化蛋糕项目/assets/visual-reproduction-v2'
const root=path.resolve(__dirname,'..'),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
async function main(){
 const entries=JSON.parse(fs.readFileSync(path.join(work,'generated-products.json')))
 const refinements=JSON.parse(fs.readFileSync(path.join(work,'product-refinements.json')))
 for(const entry of entries){const fix=refinements.find(i=>i.key===entry.key);if(fix)Object.assign(entry,fix)}
 const manifestPath=path.join(work,'asset-manifest.json'),manifest=JSON.parse(fs.readFileSync(manifestPath))
 const contact=new Jimp(1024,Math.ceil(entries.length/4)*278,0x2b1d16ff)
 const font=await Jimp.loadFont(Jimp.FONT_SANS_16_WHITE)
 for(const [index,entry]of entries.entries()){
  const source=entry.sourcePath;if(!source||!fs.existsSync(source))throw new Error('缺生成原件 '+entry.key)
  const master=path.join(work,'generated',entry.key+'.png');fs.mkdirSync(path.dirname(master),{recursive:true});fs.copyFileSync(source,master)
  const im=await Jimp.read(source)
  if(process.argv.includes('--install')){
   const outputPath=path.join(root,'miniprogram/images/shop',entry.key+'.jpg')
   await im.clone().resize(384,384).quality(86).writeAsync(outputPath)
   const item=manifest.items.find(i=>i.key===entry.key)
   Object.assign(item,{sourceKind:'generated',sourcePath:master,sourceSha256:sha(master),outputPath,outputSha256:sha(outputPath),pixelSize:[384,384],transforms:['resize 384x384','JPEG quality 86'],reviewStatus:'candidate',issues:['补全内容：与厨房实物和实际页面仍待并排验收'],prompt:entry.prompt})
  }
  const x=index%4*256,y=Math.floor(index/4)*278
  contact.composite(im.clone().contain(250,250),x+3,y).print(font,x+8,y+253,entry.key)
 }
 await contact.writeAsync(path.join(work,'generated-products-contact.jpg'))
 if(process.argv.includes('--install'))fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n')
 console.log(JSON.stringify({count:entries.length,reviewContact:path.join(work,'generated-products-contact.jpg'),productionWritten:process.argv.includes('--install')}))
}
main().catch(e=>{console.error(e);process.exitCode=1})
