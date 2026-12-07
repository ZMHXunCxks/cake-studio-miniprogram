module.exports=function(angles,reference){
  const p=getCurrentPages().pop(),r=p.webglRenderer,c=p.camera.clone(),size=r.getSize({set(x,y){return{x,y}}}),ratio=r.getPixelRatio()
  const scissor=r.getScissor({copy(v){return{x:v.x,y:v.y,z:v.z,w:v.w}}}),test=r.getScissorTest(),old=p.turntable.rotation.y
  const gl=r.getContext(),pixels=new Uint8Array(260*135*4),rows=[]
  c.position.copy(p.cameraHome);c.rotation.set(p.basePitch,p.baseYaw,0,'YXZ');c.aspect=780/826;c.updateProjectionMatrix();c.updateMatrixWorld(true)
  try{
    r.setSize(780/ratio,826/ratio,false);r.setScissor(285/ratio,101/ratio,260/ratio,135/ratio);r.setScissorTest(true)
    for(const angle of angles){
      p.turntable.rotation.y=angle;r.render(p.scene,c)
      gl.readPixels(285,101,260,135,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      let error=0
      for(let y=0;y<135;y++)for(let x=0;x<260;x++){
        const i=((134-y)*260+x)*4,j=(y*260+x)*3
        error+=Math.abs(pixels[i]-reference[j])+Math.abs(pixels[i+1]-reference[j+1])+Math.abs(pixels[i+2]-reference[j+2])
      }
      rows.push({angle,error})
    }
  }finally{
    p.turntable.rotation.y=old;r.setSize(size.x,size.y,false);r.setScissor(scissor.x,scissor.y,scissor.z,scissor.w);r.setScissorTest(test);r.render(p.scene,p.camera)
  }
  return rows
}
