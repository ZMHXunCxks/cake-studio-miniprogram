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
   const out={}
   for(const k of ['flour','milk','oil','eggs']){
    const g=p.ingredients&&p.ingredients.items&&p.ingredients.items[k]
    if(!g){out[k]='MISSING';continue}
    g.updateMatrixWorld(true)
    let meshes=0,visibleMeshes=0
    g.traverse(o=>{if(o.isMesh){meshes++;if(o.visible)visibleMeshes++}})
    out[k]={visible:g.visible,parentVisible:g.parent?g.parent.visible:null,parent:g.parent?g.parent.name:null,position:g.position.toArray().map(v=>+v.toFixed(3)),scale:g.scale.toArray().map(v=>+v.toFixed(3)),meshes,visibleMeshes,children:g.children.length}
   }
   return out
  })
  console.log(JSON.stringify(r,null,1))
 }catch(e){console.log('FAIL',e.message);process.exitCode=1}
 finally{await m.disconnect()}
})()
