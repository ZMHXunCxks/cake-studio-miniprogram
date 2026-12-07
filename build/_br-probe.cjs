const path=require('path'),automator=require(path.join(__dirname,'node_modules','miniprogram-automator'))
const wait=ms=>new Promise(r=>setTimeout(r,ms))
;(async()=>{
 const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'})
 try{
  await m.reLaunch('/pages/kitchen/kitchen')
  const start=Date.now(); let ok=false
  while(Date.now()-start<45000){
   const s=await m.evaluate(()=>{const p=getCurrentPages().pop();return {ready:p.data.ready,error:p.data.error,assets:!!p.kitchenAssets,ms:p.modelLoadMs}})
   if(s.ready||s.error){console.log(JSON.stringify(s)); ok=true; break}
   await wait(300)
  }
  if(!ok) console.log('TIMEOUT')
  const detail=await m.evaluate(()=>{
   const p=getCurrentPages().pop()
   return {ready:p.data.ready,error:p.data.error,hasAssets:!!p.kitchenAssets,modelLoadMs:p.modelLoadMs,
     hasRoundover:!!p.scene.getObjectByName('counter-front-roundover'),
     meshCount:(()=>{let n=0;p.scene.traverse(o=>{if(o.isMesh)n++});return n})()}
  })
  console.log(JSON.stringify(detail))
 }catch(e){console.log('FAIL',e.message);process.exitCode=1}
 finally{await m.disconnect()}
})()
