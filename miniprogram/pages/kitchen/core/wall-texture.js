const THREE = require('../libs/three.js')
const { loadCanvasImage } = require('./canvas-image.js')

// 用图集的原始裁切坐标算窗洞局部位置。独立采样高清图，不受 443×379 图集区域限制。
function releaseGarden(page) {
  const mesh = page._gardenPanel
  if (!mesh) return
  mesh.removeFromParent()
  mesh.material.map.dispose()
  mesh.material.dispose()
  mesh.geometry.dispose()
  page._gardenPanel = null
}

function installGarden(page, image) {
  const wall = page.walls[1]
  const shape = new THREE.Shape()
  shape.moveTo(1311,405)
  shape.lineTo(1311,194)
  shape.bezierCurveTo(1311,-17,1747,-17,1747,194)
  shape.lineTo(1747,405)
  const geo = new THREE.ShapeGeometry(shape, 64)
  const { position, uv } = geo.attributes
  const ext = new THREE.Box3().setFromBufferAttribute(wall.geometry.attributes.position).getSize(new THREE.Vector3())
  for (let i=0; i<position.count; i++) {
    const x=position.getX(i), y=position.getY(i)
    uv.setXY(i,(x-1308)/443,1-(y-30)/379)
    position.setXYZ(i,((x/2048-.5)/.4995-.5)*ext.x,((.5-y/1024)/.4995-.5)*ext.y,.001)
  }
  const map = new THREE.Texture(image)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = false
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map, toneMapped:false, side:THREE.DoubleSide}))
  mesh.name = 'garden-hd'
  mesh.matrixAutoUpdate = false
  releaseGarden(page)
  wall.add(mesh)
  page._gardenPanel = mesh
}

async function applyWallTexture(page, url) {
  if (!url || page._disposed || !page.walls || !page.walls.length) return false
  const loadId = (page._wallLoadId || 0) + 1
  page._wallLoadId = loadId
  page._wallTextureStatus = 'loading'
  const current = () => !page._disposed && page._wallLoadId === loadId
  let texture = null
  try {
    const canvas = await page.getCanvas('#tex-wall')
    if (!current()) return false
    const img = await loadCanvasImage(canvas, url)
    if (!current()) return false
    if (!(img.width > 0 && img.height > 0)) throw new Error('后墙图片尺寸无效')
    const scale = Math.min(1, 2048 / Math.max(img.width, img.height))
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0,canvas.width,canvas.height)
    // 在工作画布中消去旧花盆，原始墙图保留。邻近灰泥色沿竖向连续采样。
    const shadow=(x,y,w,h)=>{
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(w,h)
      const g=ctx.createRadialGradient(0,0,0,0,0,1)
      g.addColorStop(0,'rgba(67,31,10,.42)')
      g.addColorStop(1,'rgba(67,31,10,0)')
      ctx.fillStyle=g
      ctx.fillRect(-1,-1,2,2)
      ctx.restore()
    }
    // 逐行插值两侧灰泥，边界留羽化带，避开吊钩与踢脚线。
    function plaster(x,y,w,h) {
      const patch=ctx.getImageData(x,y,w,h), data=patch.data
      for(let j=1;j<h-1;j++){
        const start=j*w*4,end=start+4*(w-1)
        for(let i=1;i<w-1;i++){
          const u=i/(w-1), blend=Math.min(1,i/13,(w-1-i)/13,j/6,(h-1-j)/12)
          for(let c=0;c<3;c++){
            const idx=start+4*i+c
            const v=data[start+c]*(1-u)+data[end+c]*u
            data[idx]+=blend*(v-data[idx])
          }
        }
      }
      ctx.putImageData(patch,x,y)
    }
    for(const x of [279,500,715]){
      plaster(x-85,552,177,181)
      shadow(x+11,683,54,33)
      shadow(x+10,633,67,52)
    }
    const garden=await loadCanvasImage(canvas,'/images/garden-hd.jpg')
      .catch(()=>loadCanvasImage(canvas,'/pages/kitchen/images/garden.jpg')).catch(()=>null)
    if (!current()) return false
    plaster(1630,422,166,82)
    ctx.drawImage(img,1284,208,24,48,1284,254,24,151)
    ctx.drawImage(img,1750,275,44,46,1750,316,44,89)
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(1311,405)
    ctx.lineTo(1311,194)
    ctx.bezierCurveTo(1311,-17,1747,-17,1747,194)
    ctx.lineTo(1747,405)
    ctx.closePath()
    ctx.clip()
    if(garden)ctx.drawImage(garden,1308,30,443,379)
    else ctx.drawImage(img,1380,73,285,186,1308,30,443,379)
    ctx.restore()
    shadow(1530,423,291,18)
    texture = new THREE.CanvasTexture(canvas)
    if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    const material = page.walls[0].material
    const previous = material.map
    material.map = texture
    material.color.setHex(0xffffff)
    material.needsUpdate = true
    if (previous) previous.dispose()
    page._wallTexture = texture
    if (garden && garden.height >= 1024) installGarden(page, garden)
    else releaseGarden(page)
    page._wallTextureStatus = 'ready'
    return true
  } catch (error) {
    if (texture) texture.dispose()
    if (current()) page._wallTextureStatus = page._wallTexture ? 'ready' : 'fallback'
    return false
  }
}

function disposeWallTexture(page) {
  releaseGarden(page)
  page._wallLoadId = (page._wallLoadId || 0) + 1
  if (page._wallTexture) {
    page.walls[0].material.map = null
    page._wallTexture.dispose()
    page._wallTexture = null
  }
  page._wallTextureStatus = 'disposed'
}

module.exports = { applyWallTexture, disposeWallTexture }
