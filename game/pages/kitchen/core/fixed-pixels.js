// 这些纹理的像素不随订单、设备和视角改变。色彩、材质、法线与光照仍由三维渲染处理。
// 预计算文件由 tests/prepare-pixels.cjs 从原有公式生成。缓存不可用时执行原公式。
const layout = {
  wood:128*128,cloth:128*128,crumb:128*128,ovenGlow:128*128,
  turntable:128*128,grain:128*128,env:256*128,sun:256*128,wall:160*96,reflection:336*256*2
}
const cache = new Map()
let pending
function read(key,compute){
  if(!cache.has(key))cache.set(key,compute())
  return cache.get(key)
}
function preload(){
  if(pending)return pending
  pending=new Promise(resolve=>{
    const manager=wx.getFileSystemManager()
    if(!manager.readCompressedFile)return resolve(false)
    manager.readCompressedFile({
      filePath:'pages/kitchen/models/kitchen-pixels.bin.br',compressionAlgorithm:'br',
      success({data}){
        const size=Object.values(layout).reduce((sum,n)=>sum+n*4,0)
        if(!data||data.byteLength!==size)return resolve(false)
        let offset=0
        for(const name of Object.keys(layout)){
          const bytes=layout[name]*4
          cache.set(name,new Uint8Array(data,offset,bytes))
          offset+=bytes
        }
        resolve(true)
      },
      fail:()=>resolve(false)
    })
  }).catch(()=>false)
  return pending
}
module.exports={layout,read,preload,get:key=>cache.get(key)}
