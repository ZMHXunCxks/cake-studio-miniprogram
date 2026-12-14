// 笔迹与蒙版共用像素坐标。4 × 4 像素采样一次，不从显卡回读。
let total=0
for(let j=2;j<256;j+=4)for(let i=2;i<256;i+=4)if((i-128)**2+(j-128)**2<=128**2)total++
function create(cells,phase){
 return {cells,phase,d:0,s:0,top:new Uint8Array(4096),side:new Uint8Array(8192),prev:null}
}
function stroke(m,isSide,uv,paint){
 const w=isSide?512:256,r=isSide?26:22,x=uv.x*w,y=(1-uv.y)*256
 const prev=m.prev?.side===isSide?m.prev:null
 let dx=prev?prev.x-x:0,dy=prev?prev.y-y:0
 if(isSide&&Math.abs(dx)>256)dx-=Math.sign(dx)*512
 const steps=prev?Math.max(1,Math.ceil(Math.hypot(dx,dy)/8)):1
 const pixels=isSide?m.side:m.top
 for(let k=steps-1;k>=0;k--){
   const px=x+dx*k/steps,a=isSide?(px+w)%w:px,b=y+dy*k/steps
   paint(a,b,r)
   for(let j=Math.max(0,Math.floor((b-r)/4));j<64&&j*4+2<=b+r;j++){
     for(let i=Math.floor((a-r)/4);i*4+2<=a+r;i++){
       const u=i*4+2,v=j*4+2
       if(!isSide&&(u<0||u>=256||(u-128)**2+(v-128)**2>128**2))continue
       const idx=(j*w/4+(i+w/4)%(w/4))
       if(!pixels[idx]&&(u-a)**2+(v-b)**2<=r*r){
         pixels[idx]=1
         if(isSide)m.s++;else m.d++
       }
     }
   }
 }
 m.prev={side:isSide,x,y}
 const top=m.d/total,side=m.s/8192
 m.hint=m.phase.startsWith('coat')&&side<top?'补侧面':'补顶面'
 return m.phase.startsWith('coat')?top*.45+side*.55:top
}
module.exports={create,stroke}
