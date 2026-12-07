const path=require('path'),automator=require(path.join(__dirname,'node_modules','miniprogram-automator'))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
;(async()=>{
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'})
 try{
  await m.reLaunch('/pages/kitchen/kitchen')
  const start=Date.now()
  while(Date.now()-start<30000){const ok=await m.evaluate(()=>{const p=getCurrentPages().pop();return p.data.ready&&p.scene});if(ok)break;await wait(150)}
  const r=await m.evaluate(()=>{
   const p=getCurrentPages().pop()
   const V3=p.camera.position.constructor
   const g=p.ingredients.items.milk
   g.updateMatrixWorld(true)
   const box=new V3(0,0,0)
   const out=[]
   g.traverse(o=>{
    if(!o.isMesh)return
    const pos=o.geometry.attributes.position
    const min=new V3(Infinity,Infinity,Infinity),max=new V3(-Infinity,-Infinity,-Infinity)
    for(let i=0;i<pos.count;i++){const v=new V3(pos.getX(i),pos.getY(i),pos.getZ(i)).applyMatrix4(o.matrixWorld);min.min(v);max.max(v)}
    const mat=o.material
    out.push({
      name:o.name||'(unnamed)',visible:o.visible,
      material:mat.type,name2:mat.name,
      transparent:mat.transparent,opacity:mat.opacity,side:mat.side,
      depthWrite:mat.depthWrite,colorWrite:mat.colorWrite,
      hasMap:!!mat.map,
      verts:pos.count,
      worldMin:min.toArray().map(v=>+v.toFixed(3)),worldMax:max.toArray().map(v=>+v.toFixed(3))
    })
   })
   return {meshes:out,groupWorldScale:g.getWorldScale(new V3()).toArray().map(v=>+v.toFixed(3))}
  })
  console.log(JSON.stringify(r,null,1))
 }catch(e){console.log('FAIL',e.message);process.exitCode=1}
 finally{await m.disconnect()}
})()
