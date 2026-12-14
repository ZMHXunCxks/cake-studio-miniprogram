const store=require('./store.js')
const kitchen=require('./kitchen-ui.js')
const dialogs=require('./dialogs.js')
const colors={ink:'#572923',paper:'#fffaf0',cream:'#fff3dc',green:'#166d5e',gold:'#efc480',muted:'#815343',wine:'#ac2825',line:'#da9d7e',mint:'#b6e5d5'}
module.exports=function makeUI(platform,display,c){
  const ui={c,hits:[],rects:{},colors,size,layout,draw,hitAt,box,text,wrap,pic,button,row,add,clip,nav,scroll,gradient,drawMeter,progress,checks,cherries}
  const {ink,paper,green,muted}=colors
  const images=new Map()
  const thumbnails=new Map(require('../core/catalog.js').CATALOG
    .filter(i=>i.image.startsWith('/store-images/')).map((item,index)=>[item.image,index]))
  const sheet='/images/store-sheet.jpg'
  const largeImages=[]
  function fetchImage(src){
    if(images.has(src))return images.get(src)
    const im=platform.native.createImage()
    if(src.startsWith('data:')){
      const keys=[...images.keys()].filter(s=>s.startsWith('data:'))
      if(keys.length>=6)images.delete(keys[0])
    }
    images.set(src,im)
    im.onload=()=>{im.loadedOK=true;display.invalidate()}
    im.onerror=()=>{im.failed=true;console.warn('图片未加载',src.slice(0,28));display.invalidate()}
    const path=src.replace(/^\//,'')
    if(path.startsWith('store-images/')){
      if(thumbnails.has(src)){
        largeImages.push(src)
        if(largeImages.length>3)images.delete(largeImages.shift())
      }
      platform.wx.loadStoreImages().then(()=>{im.src=path}).catch(()=>{
        im.failed=true
        if(!ui.storeError){
          ui.storeError=true
          display.toast('暂时显示小图，点开商品可重试')
        }
      })
    }else im.src=path
    return im
  }
  ui.warmStore=()=>{
    ui.storeError=false
    for(const [src,im] of images)if(im.failed)images.delete(src)
    fetchImage(sheet)
  }
  ui.retryPhoto=src=>{
    if(images.get(src)?.failed)images.delete(src)
    ui.storeError=false
  }
  let page,clipArea,scroller
  function size(w,h,t,b){
    ui.unit=w/390
    ui.H=h/ui.unit
    ui.T=Math.max(42,t/ui.unit)
    ui.B=ui.H-b/ui.unit-5
    ui.compact=ui.B-ui.T<614
  }
  function layout(pg) {
    const d=pg.data,a=d.phase,u=ui.unit,small=ui.compact
    const env=pg.name==='preview'
    const showing=d.phase!=='result'&&!d.error
    const space=ui.B-ui.T
    let head=env?(d.environment?38:4):(small?67:81)+(showing?(small?50:61):0)+(d.decorPanelOpen?35:0)
    let controls=env?(d.environment?257:d.selected.cat==='filling'?325:290):
      d.viewPanelOpen?58:d.decorPanelOpen?212:d.admireMode?52:
      a==='weigh'?180:a==='write'?(d.wishMode==='plaque'?248:207):
      a==='result'?189:/Pipe$/.test(a)?166:/Spread$/.test(a)?141:/Fruit$/.test(a)?136:
      a==='deco'||a==='pipe'?137:99
    const hint=env||d.admireMode||(a==='write'&&!d.decorPanelOpen&&!d.viewPanelOpen)?0:34
    const scale=Math.min(1,Math.max(.66,(space-head-hint-175)/controls))
    const start=Math.round((ui.T+head)*u),end=Math.round((ui.B-controls*scale-hint)*u)
    const view={width:Math.round(390*u),height:Math.max(1,end-start),left:0,top:start,bottom:end,right:Math.round(390*u)}
    return {view,top:start/u,end:end/u,y:end/u+hint,scale,controls,hint}
  }
  function gradient(y,h,a,b){const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g}
  function box(x,y,w,h,r,fill,stroke){
    if(w<=0||h<=0)return
    r=Math.max(0,Math.min(r,w/2,h/2))
    c.beginPath();c.moveTo(x+r,y);c.lineTo(x+w-r,y);c.quadraticCurveTo(x+w,y,x+w,y+r)
    c.lineTo(x+w,y+h-r);c.quadraticCurveTo(x+w,y+h,x+w-r,y+h)
    c.lineTo(x+r,y+h);c.quadraticCurveTo(x,y+h,x,y+h-r);c.lineTo(x,y+r);c.quadraticCurveTo(x,y,x+r,y);c.closePath()
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.lineWidth=1;c.strokeStyle=stroke;c.stroke()}
  }
  function text(value,x,y,sz=13,color=ink,align='left',bold=false,max=370,font='sans-serif'){
    if(value===undefined||value===null)return
    c.font=(bold?'bold ':'')+sz+'px '+font
    c.textAlign=align;c.textBaseline='middle';c.fillStyle=color
    c.fillText(String(value),x,y,max)
  }
  function wrap(value,x,y,w,sz=13,color=ink,lines=2,dy=sz+5,align='left'){
    c.font=sz+'px sans-serif'
    let s='',i=0
    for(const ch of String(value||'')){
      if(c.measureText(s+ch).width>w&&i+1<lines){text(s,x,y+i*dy,sz,color,align,false,w);s='';i++}
      s+=ch
    }
    text(s,x,y+i*dy,sz,color,align,false,w)
    return (i+1)*dy
  }
  function pic(src,x,y,w,h,cover=false){
    if(!src)return
    let im
    if(thumbnails.has(src)){
      const atlas=fetchImage(sheet)
      // 列表、试摆条只解码一次图集。点大图才取原图，等待时先显示同一款小图。
      if(w>90||atlas.failed)im=fetchImage(src)
      if(!im?.loadedOK&&atlas.loadedOK){
        const i=thumbnails.get(src),side=Math.min(w,h)
        c.drawImage(atlas,i%6*160+2,Math.floor(i/6)*160+2,156,156,x+(w-side)/2,y+(h-side)/2,side,side)
        return
      }
    }else im=fetchImage(src)
    if(!im?.loadedOK||!im.width||!im.height)return
    const k=(cover?Math.max:Math.min)(w/im.width,h/im.height)
    const a=k*im.width,b=k*im.height
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(im,x+(w-a)/2,y+(h-b)/2,a,b);c.restore()
  }
  function add(x,y,w,h,action,data={},kind='tap'){
    if(ui.factor){y=ui.base+(y-ui.base)*ui.factor;h*=ui.factor}
    const id=ui.hits.length+1
    ui.hits.push({id,x,y,w,h,action,data,kind,clip:clipArea,scroll:scroller})
    return id
  }
  function hitAt(x,y){
    const inside=r=>x>=r.x&&y>=r.y&&x<=r.x+r.w&&y<=r.y+r.h
    for(let i=ui.hits.length-1;i>=0;i--){
      const hit=ui.hits[i]
      if(inside(hit)&&(!hit.clip||inside(hit.clip)))return hit
    }
  }
  function clip(x,y,w,h,fn){
    const old=clipArea
    clipArea={x,y:ui.factor?ui.base+(y-ui.base)*ui.factor:y,w,h:h*(ui.factor||1)}
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();fn();c.restore()
    clipArea=old
  }
  function scroll(id,x,y,w,h,total,vertical,fn){
    const max=Math.max(0,total-(vertical?h:w)),offset=Math.min(max,page.scroll[id]||0)
    scroller={id,offset,max,vertical}
    clip(x,y,w,h,()=>{
      add(x,y,w,h,null)
      fn(offset)
    })
    scroller=null
    if(max>0){
      const len=vertical?h:w,thumb=Math.max(14,len*len/total),pos=(len-thumb)*offset/max
      if(vertical)box(x+w-3,y+pos,2.5,thumb,1,'#c38366')
      else box(x+pos,y+h-2,thumb,2,1,'#c38366')
    }
  }
  // 樱桃餐车。仅在界面重绘时绘制，按钮命中区与画面共用尺寸。
  function checks(y,step=4){
    const strip=step*2
    box(0,y,390,strip,0,'#ffefd3')
    c.fillStyle='#b33029'
    for(let x=0;x<390;x+=step)c.fillRect(x,y+(x/step%2)*step,step,step)
  }
  function cherries(x,y){
    c.save();c.translate(x,y)
    c.lineWidth=1.6;c.strokeStyle='#43674a'
    c.beginPath();c.moveTo(-6,4);c.lineTo(0,-8);c.lineTo(6,3);c.stroke()
    c.fillStyle=green
    c.beginPath();c.moveTo(0,-8);c.quadraticCurveTo(5,-13,12,-9);c.quadraticCurveTo(4,-4,0,-8);c.fill()
    for(const j of [-1,1]){
      const cx=5*j,cy=4-j
      box(cx-5,cy-5,10,10,5,gradient(cy-5,10,'#ff7956','#ac1a1c'),'#982228')
      box(cx-3,cy-3,2.6,2.6,1.3,'#ffedd2')
    }
    c.restore()
  }
  function button(x,y,w,h,label,action,data={},style='',size=13,kind='tap'){
    const down=ui.pressed===add(x,y,w,h,action,data,kind)
    const red=style==='main',teal=['selected','active','dark'].includes(style),warn=style==='warn'
    const radius=label?Math.min(22,h/2):10,depth=down?0:2
    const face=red?['#ec5946','#bd2823','#aa251e','#8a261e']:teal?['#388575','#146654','#175c50','#124d42']:
      [warn?'#ffefdd':'#fffefa',warn?'#ffdfcb':'#fff4df','#d08c6b','#c18262']
    const color=red||teal?paper:warn?colors.wine:ink
    if(style!=='bare'){
      if(depth)box(x,y+2,w,h-2,radius,face[3])
      box(x,y+2-depth,w,h-2,radius,down?face[1]:gradient(y,h,face[0],face[1]),face[2])
      if(!down)box(x+radius*.68,y+1.5,w-1.36*radius,1,1,red||teal?'#ffffff56':'#fff')
    }
    if(!label)return
    const arrow=red&&w>=145&&label.length*size+39<=w
    const eye=action==='onToggleViewMode'&&w>=122
    const mid=y+h/2+1-depth
    text(label,x+w/2+(eye?11:arrow?-11:0),mid,size,color,'center',red||teal||size>=13,w-(arrow||eye?32:7))
    if(arrow||eye){
      c.save()
      c.translate(x+w/2+(arrow?1:-1)*(label.length*size/2+6),mid)
      c.strokeStyle=c.fillStyle=color;c.lineWidth=1.6;c.lineJoin=c.lineCap='round'
      c.beginPath()
      if(arrow){
        c.moveTo(-6,0);c.lineTo(6,0);c.moveTo(1,-4);c.lineTo(6,0);c.lineTo(1,4)
      }else{
        c.moveTo(-8,0);c.bezierCurveTo(-4,-7,4,-7,8,0);c.bezierCurveTo(4,7,-4,7,-8,0)
      }
      c.stroke()
      if(eye)box(-2.5,-2.5,5,5,2.5,color)
      c.restore()
    }
  }
  function row(y,h,items,x=12,w=366,g=6){
    const unit=(w-g*(items.length-1))/items.reduce((a,b)=>a+(b[4]||1),0)
    for(const [label,action,data,style,weight,sz] of items){
      const width=unit*(weight||1)
      button(x,y,width,h,label,action,data,style,sz)
      x+=width+g
    }
  }
  function nav(title,back=true){
    box(0,0,390,ui.T,0,colors.cream)
    checks(ui.T-43,4)
    box(0,ui.T-1,390,1,0,'#e7c1a2')
    if(back){add(0,ui.T-42,71,42,'back');text('‹',12,ui.T-18,28,ink)}
    cherries(191-title.length*8,ui.T-18)
    text(title,209,ui.T-17,16,'#73231f','center',true,135)
  }
  function progress(x,y,w,pct){
    box(x,y,w,6,3,'#eed2b6')
    box(x,y,w*Math.min(100,Math.max(0,pct))/100,6,3,green)
  }
  function drawMeter(ctx,pg,b){
    const prev=c;c=ctx
    c.clearRect(0,0,b.w,b.h)
    const d=pg.data,m=pg._scale,cls=m?.feedback?.cls||d.feedbackCls
    const color=cls==='bad'?colors.wine:cls==='ok'?green:ink
    const grams=Math.round(m?.value??d.scaleWeight)
    c.save()
    c.scale(b.w/368,b.h/49)
    box(0,0,368,49,0,colors.cream)
    text(grams,2,13,22,color,'left',true,45)
    text('g   / 目标 '+d.scaleTargetGrams+'g'+(d.scaleIsEgg?' · '+d.currentTarget+' 枚 × 50g':''),49,16,13,ink,'left',true)
    text(m?.feedback?.text||d.feedbackText,2,39,13,color,'left',false,186)
    const it=d.recipe.find(r=>r.key===d.currentKey)
    const goal=Math.max(1,d.scaleTargetGrams),tol=d.scaleIsEgg?0:(it?.tol||0)
    // 末段放大至目标附近，颜色仍使用称量判定的原始精度。
    const range=Math.max(tol*4,goal*.09)
    const mark=v=>282+Math.max(-81,Math.min(81,81*(v-goal)/range))
    box(199,31,166,10,5,'#e9c9ab')
    box(mark(goal-tol)-2,31,mark(goal+tol)-mark(goal-tol)+4,10,3,'#439274')
    box(281,27,2,17,1,ink)
    box(mark(m?.value??grams)-3,29,6,15,3,color,colors.paper)
    text(tol?'合格 '+(goal-tol)+' – '+(goal+tol)+' g':'目标 '+goal+' g',282,14,11,green,'center',true,157)
    c.restore()
    c=prev
  }
  function draw(pg){
    page=pg;ui.hits=[];ui.rects={};ui.meter=null;ui.factor=null
    c.save();c.scale(ui.unit,ui.unit);c.clearRect(0,0,390,ui.H)
    if(pg.name==='home'&&ui.entry?.open)ui.entry.draw(ui)
    else if(pg.name==='home')store.home(ui,pg.data)
    else if(pg.name==='shop')store.shop(ui,pg.data)
    else {
      const l=layout(pg),d=pg.data
      ui.nav(pg.name==='kitchen'?'操作台':'商品试摆')
      box(0,ui.T,390,l.top-ui.T,0,colors.cream)
      box(0,l.end,390,ui.H-l.end,0,colors.cream)
      if(d.ready&&!d.error)add(0,l.top,390,l.end-l.top,'canvas',{},'scene')
      if(pg.name==='kitchen')kitchen.head(ui,d,l)
      else store.previewHead(ui,d,l)
      c.save();ui.factor=l.scale;ui.base=l.y;c.translate(0,l.y);c.scale(1,l.scale);c.translate(0,-l.y)
      if(d.ready&&!d.error){
        if(pg.name==='kitchen')kitchen.controls(ui,d,l)
        else store.preview(ui,d,l)
      }
      ui.factor=null;c.restore()
      if(!d.ready||d.error||d.renderPaused){
        const mid=(l.top+l.end)/2
        box(0,l.top,390,l.end-l.top,0,'#472b21')
        text(d.error?'3D 初始化失败':d.renderPaused?'画面暂停':pg.name==='preview'?'正在准备试摆场景…':'正在打开厨房…',195,mid-23,17,paper,'center',true)
        if(!d.error&&!d.renderPaused&&pg.name==='kitchen'){
          const steps=['读取模型','准备烘焙台','摆放工具','准备食材','准备灯光和材质','布置厨房']
          const stage=Math.max(0,steps.indexOf(d.loadingStep))
          for(let i=0;i<steps.length;i++)box(129+i*23,mid+2,18,4,2,i<=stage?'#ffb59b':'#896552')
          text(steps[stage],195,mid+27,12,'#d4bc9d','center')
        }
        if(d.error)wrap(d.error,195,mid+4,345,12,'#ffdab4',4,16,'center')
        if(d.error||d.renderPaused)button(106,mid+72,178,36,d.error?'返回上一级':'点此恢复',d.error?'back':pg.name==='preview'?'onRetry':'onResetView',{},'main')
      }
      dialogs(ui,pg,l)
    }
    if(pg.name==='kitchen'&&pg.data.ready&&!pg.data.orderDetailsOpen&&!pg.data.resultModalOpen&&!pg.data.scoreDetailsOpen&&!pg.data.pendingMaterial){
      add(127,ui.T-40,136,37,()=>{ui.stats=display.metrics.tap()})
    }
    if(ui.stats){
      ui.meter=null;ui.hits=[]
      box(0,0,390,ui.H,0,'#25170fc9')
      box(26,ui.H/2-133,338,266,16,paper)
      text('本机运行记录',195,ui.H/2-96,18,ink,'center',true)
      ui.stats.forEach((v,i)=>text(v,195,ui.H/2-60+i*25,13,ink,'center',false,312))
      text('仅在本机显示  ·  点此收起',195,ui.H/2+103,12,muted,'center')
      add(0,0,390,ui.H,()=>{ui.stats=null})
    }
    if(ui.photo){
      ui.meter=null
      const {list,index}=ui.photo
      box(0,0,390,ui.H,0,'rgba(23,16,10,.96)');add(0,0,390,ui.H,()=>{ui.photo=null})
      pic(list[index],14,ui.T+42,362,ui.B-ui.T-118)
      row(ui.B-58,40,[['上一张',()=>{ui.photo.index=(index+list.length-1)%list.length}],['关闭 '+(index+1)+' / '+list.length,()=>{ui.photo=null},{},'main'],['下一张',()=>{ui.photo.index=(index+1)%list.length}]])
    }
    if(!ui.stats&&ui.message&&!pg.data.resultModalOpen&&!pg.data.orderDetailsOpen&&!pg.data.pouring){
      const y=pg.name==='kitchen'?layout(pg).top+8:ui.H*.44
      box(22,y,346,46,12,'rgba(30,25,18,.94)')
      wrap(ui.message,195,y+(ui.message.length>22?15:23),322,14,paper,2,17,'center')
    }
    c.restore()
  }
  return ui
}
