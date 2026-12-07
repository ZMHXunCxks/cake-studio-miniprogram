const Jimp=require('jimp'),path=require('node:path')
async function main(){
 const base=path.resolve(__dirname,'..')
 const image=await Jimp.read(path.join(base,'docs/visuals/home-style-v1.1/kitchen-concept.png'))
 image.crop(0,392,235,380)
 image.scan(0,0,image.bitmap.width,image.bitmap.height,function(x,y,i){const [r,g,b]=this.bitmap.data.subarray(i,i+3);if(!(g>r*.8&&g>b*1.4&&g>20))this.bitmap.data[i+3]=0})
 await image.writeAsync(path.join(base,'miniprogram/pages/kitchen/images/reference-plant.png'))
 console.log('参考绿植可见叶片颜色提取完成；非原图独立透明素材，边缘与侧面仍待验收')
}
main().catch(e=>{console.error(e);process.exitCode=1})
