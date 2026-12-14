// 九道工序共用同一条金色进度线，图标直接按屏幕分辨率绘制。
function symbol(c,i,color) {
  c.strokeStyle=c.fillStyle=color
  c.lineWidth=1.35
  c.lineCap='round';c.lineJoin='round'
  function line(...xy) {
    c.beginPath();c.moveTo(xy[0],xy[1])
    for(let j=2;j<xy.length;j+=2)c.lineTo(xy[j],xy[j+1])
    c.stroke()
  }
  function dot(x,y,r) {c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
  function oval(x,y,w,h) {c.save();c.translate(x,y);c.scale(w,h);c.beginPath();c.arc(0,0,1,0,Math.PI*2);c.restore();c.stroke()}
  switch(i){
    case 0:
      oval(0,-3,7,2.4)
      line(-7,-3,-7,3);line(7,-3,7,3)
      c.beginPath();c.moveTo(-7,3);c.bezierCurveTo(-5,6,5,6,7,3);c.stroke()
      break
    case 1:
      line(-7,-2,7,-2);c.beginPath();c.arc(0,-2,6,0,Math.PI);c.stroke()
      line(-3,5,3,5);dot(0,-5,1);dot(-3,-6,.8);dot(3,-5.8,.8)
      break
    case 2:
      c.strokeRect(-6.5,-6,13,12);line(-6,-2.5,6,-2.5);dot(-4,-4.3,.65);dot(-1.3,-4.3,.65)
      line(-4,3,4,3);line(-3,2,-1,.5,1,.5,3,2);break
    case 3:
      line(-5,-5,5,-5,2,3,-2,3,-5,-5);line(-2,3,-2,6,2,6,2,3);line(-2,-4,0,0,2,-4)
      break
    case 4:
      for(let k=-4;k<=4;k+=4)line(-7,k,0,k+2,7,k)
      line(-7,-4,0,-6,7,-4);break
    case 5:
      line(-7,6,4,6);line(-6,3,1,-4,4,-1,-3,4,-6,3);line(2,-3,5,-6,7,-4,4,-1)
      break
    case 6:
      for(let j=0;j<6;j++){c.rotate(Math.PI/3);oval(0,-4,1.65,2.4)}
      dot(0,0,1.35);break
    case 7:
      line(-6,-3,-2,-4,0,-7,2,-4,6,-3,4,1,4,5,0,4,-4,5,-4,1,-6,-3)
      dot(-1,0,.7);dot(1.5,2,.7);dot(1,-2,.7);break
    case 8:
      line(-6,5,-4,1,4,-7,7,-4,-1,4,-6,5);line(2,-5,5,-2);line(-1,6,6,6);break
  }
}
module.exports=function stages(u,d,y,h) {
  const {c,text,box}=u,compact=h<43
  const step=42,cx=i=>27+i*step,cy=y+(compact?11.8:14.4)
  const r=compact?9.2:11
  const {ink,wine,green,paper,muted}=u.colors
  c.save()
  for(let i=0;i<8;i++){
    const done=d.stages[i].state==='done'
    box(cx(i),cy-.75,step,1.5,0,done?'#64a290':'#dfb493')
  }
  d.stages.forEach((s,i)=>{
    const x=cx(i),active=s.state==='current',done=s.state==='done'
    const w=active?30:24
    if(active)box(x-w/2,cy-r+2,w,r*2,8,'#91261c')
    box(x-w/2,cy-r,w,r*2,8,active?u.gradient(cy-r,2*r,'#e75544','#bc2623'):done?'#e5f5e9':paper,
      active?wine:done?'#76b3a0':'#d9ab8d')
    c.save();c.translate(x,cy);if(compact)c.scale(.89,.89)
    symbol(c,i,active?paper:done?green:muted)
    c.restore()
    if(done){
      box(x+4,cy+2,10,10,5,green,paper)
      c.strokeStyle=paper;c.lineWidth=1.2;c.beginPath();c.moveTo(x+6,cy+7);c.lineTo(x+8,cy+9);c.lineTo(x+12,cy+5);c.stroke()
    }
    text(s.name,x,y+h-8,compact?10.5:11.5,active?wine:done?green:ink,'center',active,37)
  })
  c.restore()
}
