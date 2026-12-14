function decode(url) {
  return new Promise((resolve, reject) => {
    const image = wx.createImage()
    const timeout = setTimeout(() => finish(new Error('图片加载超时：' + url)), 8000)
    function finish(error) {
      clearTimeout(timeout)
      image.onload = image.onerror = null
      if (error) reject(error)
      else resolve(image)
    }
    image.onload = () => finish()
    image.onerror = () => finish(new Error('图片加载失败：' + url))
    try { image.src = url.replace(/^\//, '') } catch (error) { finish(error) }
  })
}

// 首页预取首屏资源，失败则在使用时重试。仅保留小型常用贴图，避免长驻大图。
const pending = new Map()
function loadCanvasImage(canvas,url) {
  if(pending.has(url))return pending.get(url)
  const result=decode(url)
  if(/\/(beam-wood|mat-wood|mat-kraft|mat-milk|tool-walnut|cake-crust|cake-crumb)\./.test(url)){
    pending.set(url,result)
    result.catch(()=>pending.delete(url))
  }
  return result
}
// 大图仅在首次解码到首帧之间暂存，避免多个场景长期占用图片内存。
function prefetchRoom(){
  for(const url of ['/images/garden-hd.jpg',...['bakery-walls-v3.jpg','floor-wood.jpg','reference-plant-v2.png'].map(file=>'/pages/kitchen/images/'+file)]){
    if(pending.has(url))continue
    const job=decode(url)
    pending.set(url,job)
    const release=()=>{if(pending.get(url)===job)pending.delete(url)}
    job.then(()=>setTimeout(release,2000),release)
  }
}
function prefetch() {
  const files=['mat-wood.jpg','beam-wood.jpg','mat-kraft.jpg','mat-milk.png','tool-walnut.jpg','cake-crust.jpg','cake-crumb.jpg']
  for(const file of files)loadCanvasImage(null,'/pages/kitchen/images/'+file).catch(()=>{})
}
module.exports = { loadCanvasImage, prefetch, prefetchRoom }
