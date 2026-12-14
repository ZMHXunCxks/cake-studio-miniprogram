const drawStages=require('./stages.js')
const {walls}=require('./store.js')
function lettering(u,d,y){
  const {box,text,add,scroll,gradient}=u
  const plaque=d.wishMode==='plaque',{ink,green,muted,cream}=u.colors
  const applied=!!d.wishLocation&&!!d.wish?.trim()&&!d.wishApplying
  const pressed=(...args)=>u.pressed===add(...args)
  text('祝福题字',17,y+21,16,ink,'left',true,105)
  box(156,y+4,218,34,17,'#f2dfc4')
  for(const [i,key,label] of [[0,'cake','蛋糕表面'],[1,'plaque','巧克力铭牌']]){
    const x=158+107*i,active=d.wishMode===key
    const down=pressed(x,y+3,107,36,'onWishMode',{mode:key})
    if(active||down)box(x,y+6,107,30,15,down?'#154e42':gradient(y+6,30,'#398876',green))
    text(label,x+53.5,y+21,12,active||down?cream:muted,'center',true)
  }
  const focus=pressed(16,y+44,358,45,'keyboard')
  box(16,y+44,358,45,10,focus?'#ffebd0':'#fffcf5',focus?green:'#ce9073')
  const c=u.c
  c.save();c.translate(37,y+66);c.rotate(.68)
  box(-2,-9,4,14,1,'#85643d');box(-1,6,2,3,1,'#85643d')
  c.restore()
  text(d.wish||'轻触输入祝福',58,y+66,16,d.wish?'#392918':'#8f7655','left',!!d.wish,229,'serif')
  text(Array.from(d.wish||'').length+' / 8',356,y+67,12,'#80633f','right')
  function palette(id,at,label,values,key){
    text(label,18,at+17,12,ink,'left',true)
    const w=74
    scroll(id,78,at,296,39,w*values.length,false,offset=>{
      values.forEach((v,i)=>{
        const x=78+w*i-offset
        if(x>=374||x+w<=78)return
        const active=key===v.key,down=pressed(x,at,w-3,34,'onWishColor',{palette:id,key:v.key})
        box(x,at+1,w-4,32,16,down?'#164d42':active?green:'#fffaf0',active?green:'#daa487')
        if(v.css)box(x+7,at+9,16,16,8,v.css,active?'#fff1d7':'#a69d80')
        else text('✦',x+15,at+17,15,active||down?cream:green,'center')
        text(v.name,x+(w+18)/2,at+17,11.5,active||down?cream:ink,'center',active,w-31)
      })
    })
  }
  palette('ink',y+98,'字色',d.wishInks,d.wishInk)
  if(plaque){palette('board',y+139,'牌色',d.wishBoards,d.wishBoard);y+=41}
  const note=applied?'已写在'+d.wishLocation+'  ·  '+(d.wishStyle||'奶油')+'字':'客人想写「'+(d.order?.wish||'')+'」'
  text(note,195,y+148,11.5,muted,'center',false,340)
  for(const [i,label,action] of [[0,d.wishApplying?'书写中…':applied?'重新题字':'写上祝福','onApplyWish'],[1,'出品评分','onProduce']]){
    u.button(16+i*184,y+162,174,39,label,action,{},applied===!!i?'main':'',14)
  }
}

function drawBrand(c,h=28){
  c.save()
  c.translate(8,2+h*.5)
  c.lineCap='round';c.lineJoin='round'
  const ivory='#ffefd7',gold='#efc480'
  function line(points,color,lw=.9){
    c.strokeStyle=color;c.lineWidth=lw;c.beginPath()
    for(let i=0;i<points.length;i+=2){
      if(!i)c.moveTo(points[i],points[i+1]);else c.lineTo(points[i],points[i+1])
    } c.stroke()
  }
  function dot(x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
  function label(v,x,y,f,col,align='left'){
    c.font=f;c.fillStyle=col;c.textBaseline='middle';c.textAlign=align;c.fillText(v,x,y)
  }
  function diamond(x,y,r,col){
    c.beginPath();c.moveTo(x,y-r);c.lineTo(x+.58*r,y);c.lineTo(x,y+r);c.lineTo(x-.58*r,y);c.closePath();c.fillStyle=col;c.fill()
  }
  c.strokeStyle=gold;c.lineWidth=1.3
  c.beginPath();c.moveTo(2,-1);c.lineTo(2,-9);c.lineTo(7,-5);c.quadraticCurveTo(11,-6,15,-5)
  c.lineTo(20,-9);c.lineTo(20,-1);c.bezierCurveTo(23,10,-1,10,2,-1);c.stroke()
  dot(7.4,-.5,1,ivory);dot(14.6,-.5,1,ivory)
  line([9.7,2.3,11,3.5,12.3,2.3],gold,1.1)
  line([.1,1.1,4.8,2.2],gold);line([17.2,2.2,22,1.1],gold)
  line([.5,4,4.8,3.9],gold);line([17.2,3.9,21.5,4],gold)
  diamond(11,-8.6,2,gold)
  label('蛋糕体验坊',27,.45,'bold 14px sans-serif',ivory)
  line([28,10,87,10],'#9a7953',.65);diamond(93,10,1.7,gold)
  c.restore()
}

function head(u,d,l){
  const {text,box,row,colors:{ink,muted,paper},T}=u
  const h=u.compact?25:28
  box(7,T+2,105,h,9,u.gradient(T+2,h,'#99342b','#74221c'),'#67241d')
  box(8.5,T+3.5,102,h-3,8,null,'#d69260')
  u.c.save();u.c.translate(2,T);drawBrand(u.c,h);u.c.restore()
  row(T+2,h,[['回到操作位','onResetView',{},'',1.13,11.5],['视角','onOpenViews',{},d.viewPanelOpen?'active':'',.7,11.5],['背景装饰','onOpenDecor',{},d.decorPanelOpen?'active':'',1,11.5],d.phase==='result'?['回店','onGoHome',{},'dark',1,11.5]:['重做本单','askRestart',{},'warn',1,11.5]],116,266,5)
  const bottom=l.top-(d.decorPanelOpen?35:0),bandHeight=u.compact?38:46,y=bottom-bandHeight
  if(d.decorPanelOpen)walls(u,d,l.top-33)
  if(d.order&&d.phase!=='result'&&!d.error){
    const t=T+h+5,H=y-t-3,o=d.order
    u.rects['.order-line']={left:10,top:t,width:370,height:H}
    const {cream,green,wine,line}=u.colors
    box(10,t,370,H,8,paper,line)
    const short=u.compact,x=short?49:61,stub=297
    u.pic('/images/order-cake.png',12,t+H*.10,x-13,H*.80)
    box(stub,t+1,82,H-2,7,'#ffebd6')
    for(let k=6;k<H-5;k+=5)box(stub,t+k,1,3,0,'#cf8764')
    for(const edge of [t,t+H])box(stub-4,edge-4,8,8,4,cream)
    text(o.title,x,t+H*.20,short?12:14,ink,'left',true,stub-x-6)
    const filling=(d.coatName||o.creamName)+' · '+o.fillingText
    const desc=(filling.length>18?'':'外层')+filling
    text(d.quick?'奶油花 '+o.rosettes+' 朵  ·  水果自由点缀':desc,x,t+H*.52,short?10.5:11.5,muted,'left',false,stub-x-5)
    text('写「'+o.wish+'」',x,t+H*.82,short?10.5:11.5,green,'left',true,stub-x-6)
    box(307,t+H*.30-7,14,14,7,u.gradient(t+H*.30-7,14,'#ffdf79','#edaa30'),'#c58025')
    text('✦',314,t+H*.30,10,'#9a5915','center')
    text(d.quick?'练习':o.quote,348,t+H*.30,short?16:19,wine,'center',true,48)
    text('看整张单子 ›',338,t+H*.75,short?10:11,ink,'center',false,78)
    u.add(10,t,370,H,'onOpenOrder')
  }
  drawStages(u,d,y,bandHeight)
  if(l.hint){
    const prep=['weigh','separate','yolkMix','whip','foldReady','fold'].includes(d.phase)&&!d.decorPanelOpen
    const hint=d.layerBusy?'正在盖上蛋糕片，请稍候…':d.decorPanelOpen?(d.decorPlacementKey?'拖到左右边缘转镜头，松手保存':'拖动画框改位置，拖动空白处转视角'):d.tip
    box(0,l.end,390,l.hint,0,u.gradient(l.end,l.hint,'#c6eadc','#a6d9c7'))
    const t=(prep?'备料 '+d.subStep+'/5 · ':'')+(d.debugLine||hint||'')
    u.wrap(t,195,l.end+(t.length>29?10:17),368,12,'#174e43',2,14,'center')
  }
}
function choices(u,id,y,list,selected,action,field='key',palette='',x=12,w=366,tile=91){
  u.scroll(id,x,y,w,38,tile*list.length,false,off=>{
    list.forEach((i,j)=>{
      const a=x+j*tile-off
      if(a+tile<x||a>x+w)return
      const key=i[field]??i.key,active=key===selected
      const fruit=['strawberry','mango','blueberry'].includes(key)&&i.owned!==false
      const label=i.name+(i.owned===false?' · '+i.price+' 金币':'')
      u.button(a,y,tile-5,33,fruit||i.css?'':label,action,{[field]:key,palette},active?'active':'',12)
      if(fruit||i.css){
        const cx=a+(fruit?tile*.5-24:15),cy=y+16
        if(i.css)u.box(cx-7,cy-7,14,14,7,i.css,'#a99073')
        else fruitIcon(u,cx,cy,key)
        u.text(i.name,a+(tile-5)/2+10,cy,12,active?u.colors.paper:u.colors.ink,'center',true,tile-32)
      }
    })
  })
}
function fruitIcon(u,x,y,key){
  const {c,box,gradient}=u
  if(key==='blueberry'){
    for(const [dx,dy] of [[-3,-2],[3,2]]){
      box(x+dx-5.5,y+dy-5.5,11,11,6,gradient(y+dy-5,10,'#abaedb','#4c4574'),'#51446c')
      u.text('✦',x+dx,y+dy-2,8,'#403757','center')
    }
  }else if(key==='mango'){
    box(x-8,y-6,16,14,4,gradient(y-6,14,'#ffdf75','#ec961e'),'#c27b20')
    box(x-7,y-7,14,7,3,'#ffe483')
  }else{
    c.save();c.translate(x,y)
    c.fillStyle=gradient(-6,14,'#ff7360','#b92329')
    c.beginPath();c.moveTo(0,9);c.bezierCurveTo(-13,0,-8,-9,0,-6);c.bezierCurveTo(8,-9,13,0,0,9);c.fill()
    box(-5,-8,10,3,2,'#68a34d')
    for(const [x1,y1] of [[-4,-2],[2,-3],[-1,2],[3,1]])box(x1,y1,1.5,2,.75,'#ffdc95')
    c.restore()
  }
}
function decorate(u,d,y){
  const {row,text,pic,button,scroll,box}=u
  row(y,32,[[d.decorMiddleView?'返回原视角':'全局中间视角','onToggleDecorMiddleView'],['完成','onResetView',{},'main']])
  scroll('decor',10,y+38,370,126,d.environmentOptions.length*137,false,off=>{
    d.environmentOptions.forEach((i,j)=>{
      const x=11+j*137-off,k={key:i.key}
      if(x>380||x<-125)return
      box(x,y+39,131,120,9,u.colors.paper)
      pic(i.image,x+6,y+44,44,41)
      text(i.name,x+52,y+63,12,'#422f20','left',true,75)
      if(i.on)button(x+5,y+88,57,30,'查看','onPreviewDecor',k)
      button(x+(i.on?66:5),y+88,i.on?60:120,30,i.on?'撤下':'布置','onToggleDecor',k,i.on?'main':'')
      if(i.on&&i.movable)button(x+5,y+121,121,32,d.decorPlacementKey===i.key?'取消选位':'改位置','onSelectDecorPosition',k,'dark')
    })
    if(!d.environmentOptions.length)text('商城购买的店铺布置会出现在这里。',195,y+92,13,'#816346','center')
  })
  button(12,y+168,366,34,'去商城挑选装饰  ›','onGoShop',{},'dark')
}
function controls(u,d,l){
  const {text,box,button,row,progress}=u
  const {ink,muted,green,wine,cream,paper}=u.colors
  u.checks(l.y,3)
  let y=l.y+8
  const a=d.phase
  const main=(label,action,at=y,h=40)=>button(12,at,366,h,label,action,{},'main',15)
  const note=(label,at)=>text(label,195,at,12,muted,'center',false,365)
  if(d.viewPanelOpen){
    const options=[['全景','wide'],['全屋','room'],['正面','front'],['左侧','left'],['右侧','right'],['顶面','top'],['返回操作','work']]
    row(y+3,40,options.map(([label,view])=>[label,'onChooseView',{view},view===d.viewPreset?'active':'',view==='work'?1.6:1,12]),8,374,3)
    return
  }
  if(d.decorPanelOpen){
    box(7,y-2,376,207,14,'#fff3da','#bc915a')
    u.light=true;decorate(u,d,y);u.light=false;return
  }
  if(d.admireMode){
    row(y,39,[['再看结果','onReopenResult'],[d.quick?'去选下一单':'继续下一单','onNextOrder',{},'main'],['回到主界面','onGoHome']])
    return
  }
  if(a==='weigh'){
    d.recipe.forEach((i,j)=>{
      const x=10+75*j
      button(x,y,70,40,'','onSelectIngredient',{key:i.key},i.key===d.currentKey?'active':i.confirmed?'dark':'')
      const color=i.key===d.currentKey||i.confirmed?paper:ink
      text(i.name,x+35,y+13,12,color,'center',true)
      text(i.confirmed?'已确认':'目标 '+i.target+i.unit,x+35,y+28,10.5,color,'center')
    })
    u.meter={x:11*u.unit,y:(l.y+49*l.scale)*u.unit,w:368*u.unit,h:50*l.scale*u.unit}
    if(!d.currentConfirmed){
      if(d.currentUnit==='枚'&&d.scaleWeight>d.scaleTargetGrams)note('数量过多，请先放回蛋托',y+114)
      else if(d.currentUnit==='枚'&&d.scaleWeight===d.scaleTargetGrams)note('已取齐 4 枚鸡蛋，点下方「确认这份」',y+114)
      else if(d.currentUnit==='枚')main('加一枚鸡蛋','onAddEgg',y+98,36)
      else button(11,y+98,368,36,d.pouring?'倒入中… 松手停止':'按住倒入','onPourStart',{},'main',15,'hold')
    }else note('这份已确认，可选择下一种材料',y+114)
    row(y+139,33,[[d.currentUnit==='枚'?'放回蛋托':'倒掉重称','onDiscard',{},'warn'],[d.currentConfirmed?'已确认':'确认这份','onConfirmIngredient',{},'main',1.18]])
    return
  }
  const steps={
    separate:['磕一枚鸡蛋（剩 '+d.eggsLeft+' 枚）','onSeparateTap','剩余 '+d.scaleWeight+'g / '+d.scaleTargetGrams+'g   ·   蛋清入右碗，蛋黄入左碗'],
    foldReady:['把蛋白霜拌入蛋黄糊','onFoldTap','蛋白霜已打到硬性发泡，糖已分三次加完'],
    bake:[d.preheating?'预热中…':'开始烤胚','onBake','面糊已入模 · 烤箱先预热到 150°C'],
    nozzlePlace:['放入花嘴','onNozzlePlace','星形花嘴在案板右前方，先套进裱花袋口'],
    nozzleScrew:['旋紧','onNozzleScrew','花嘴已套入袋口，旋紧才能用'],
    slice:[d.cutting?'横切分片中…':'切第 '+(d.sliceCount+1)+' 刀','onSliceTap','横切两刀分成三片。拖动画面可以换个角度看。']
  }
  if(steps[a]){
    const [label,action,hint]=steps[a];main(label,action,y+5,44);note(hint,y+71);return
  }
  if(['whip','fold','yolkMix','baking'].includes(a)){
    const pct=a==='baking'?d.bakeProgress:d.stirProgress
    const title=a==='baking'?(d.cooling?'震模 · 倒扣冷却':'烘烤中'):a==='whip'?'打发蛋白':a==='fold'?'翻拌面糊':pct<34?'油奶乳化':'搅拌蛋黄糊'
    text(title+'    '+pct+'%',195,y+14,16,ink,'center',true)
    progress(18,y+31,354,pct)
    note(a==='whip'?d.whipStage+'  '+d.sugarNote:a==='fold'&&d.defoam?'消泡 '+d.defoam+'% · 太猛了，轻一点！':a==='baking'?(d.cooling?'出炉先震模排气，再倒扣冷却，戚风才不会回缩':'烤箱工作中…'):a==='yolkMix'&&pct<34?'先把玉米油和牛奶搅到乳化，再加蛋黄和面粉':'在屏幕上画圈，画满两圈完成',y+57)
    if(a==='whip'||(a==='fold'&&d.defoam)||(a==='yolkMix'&&pct<34))note('在屏幕上画圈，画满两圈完成',y+78)
    return
  }
  if(/(Pipe|Spread)$/.test(a)){
    const pipe=a.endsWith('Pipe'),coat=a.startsWith('coat')
    const title=coat?'外层奶油 · '+d.coatName:a.startsWith('fill1')?'第一层夹心':'第二层夹心'
    const pct=d.spreadProgress,goal=pipe?80:85,ok=pct>=goal
    const depth=ok?'#104a40':'#8b251e',tone=ok?green:wine
    box(12,y+1,102,65,14,depth)
    box(12,y,102,64,14,u.gradient(y,64,ok?'#328b76':'#c64432',tone),depth)
    box(14,y+2,98,60,12,null,'#ffe2bd')
    text(pct+'%',63,y+21,27,paper,'center',true,76)
    for(const x of [23,103])text('✦',x,y+14,10,'#ffe0a5','center')
    text(ok?'✓ 已达标':pct>0?d.gapHint:pipe?'奶油覆盖':'抹平进度',63,y+49,11.5,paper,'center',true)
    text((coat?d.coatName+'奶油':title)+' · '+(pipe?'挤奶油':'抹面'),126,y+12,14,ink,'left',true,178)
    text('目标 '+goal+'%',377,y+12,11.5,green,'right',true)
    progress(126,y+25,250,pct)
    box(126+2.5*goal,y+23,1.6,10,1,ink)
    text('转盘速度',126,y+49,12,ink,'left',true)
    const sx=196,sw=135,k=sx+sw*d.turnSpeed/100
    box(sx,y+46,sw,6,3,'#e3c39f');box(sx,y+46,k-sx,6,3,wine)
    box(k-10,y+39,20,20,10,paper,wine);box(k-4,y+45,8,8,4,wine)
    text(d.turnSpeed,378,y+49,16,wine,'right',true,34)
    u.add(sx,y+31,sw,37,'onTurnSpeedChange',{},'slider')
    row(y+72,38,[[d.viewMode?'返回操作':'转动视角','onToggleViewMode',{},'',1,14],[pipe?'挤好了，去抹平':coat?'完成抹面':'抹好了，放夹心',pipe?'onPipeDone':'onSpreadDone',{},'main',1.35,15]])
    if(pipe){
      if(!coat)choices(u,'cream',y+115,d.creamColors,d.creamColor,'onSelectCreamColor','key','',10,d.appliedCream?246:370,d.appliedCream?80:93)
      if(coat)text(d.materialNote||'按订单指定外层颜色',14,y+132,11,muted,'left',false,239)
      if(d.appliedCream)button(261,y+115,117,33,d.reworking?'正在刮除…':'刮净本层奶油','onClearCream',{},'warn',12)
    }else note('抹刀平贴顶面，抹侧边时把刀立起来',y+122)
    return
  }
  if(a.endsWith('Fruit')||a==='deco'){
    const deco=a==='deco',list=deco?d.decoOptions:d.fillingOptions
    choices(u,a,y,list,deco?d.decoType:d.fruitType,deco?'onSelectDeco':'onSelectFruit','type','',11,368,121)
    if(!list.length)note('这单只要奶油花，可以写字了。',y+15)
    const count=deco?d.decoCount:d.fruitCount
    text(deco?(d.decoReady||!d.order.decorations?.length?'已满足 · 水果自由摆':'装饰盒 · 已摆 '+count+' 件'):(d.fillingHint||'按口味搭配，用量随意'),15,y+59,13,ink,'left',true,224)
    if(count)button(243,y+42,134,32,deco?'撤销上一件':d.reworking?'正在取走…':'取走错料 / 重摆',deco?'onUndoDecoration':'onClearFruit',{},'warn',12)
    if(!deco&&d.materialNote)note(d.materialNote,y+80)
    main(deco?'去写祝福':a==='fill1Fruit'?'盖上第二片':'盖上第三片',deco?'onFinishDeco':'onNextLayer',y+89,36)
    return
  }
  if(a==='pipe'){
    text('花嘴大小    ·    已挤 '+d.rosetteCount+' 朵 / 需 '+d.order.rosettes+' 朵',195,y+11,14,ink,'center',true)
    row(y+26,31,['小','中','大'].map(t=>[t,'onFlowerSize',{size:t},(d.flowerSize||'中')===t?'active':'']))
    row(y+64,37,[['撤销一朵','undoFlower',{},'warn'],[d.pipeBusy?'正在挤花…':'挤花完成，去装饰','onFinishPipe',{},'main',2]])
    note(d.rosetteCount>=d.order.rosettes?'花数已满足，可以继续挤或去装饰。':'点蛋糕挤花，拖动空处可以转动视角。',y+117)
    return
  }
  if(a==='write')return lettering(u,d,y)
  if(a==='result'){
    if(d.resultModalOpen)return
    // 图片只占据右上角，所有扣分项在独立行内。超过四项时，保留入口查看完整原因。
    box(11,y,368,136,14,paper,'#d79870')
    text(d.score+' 分',24,y+22,22,ink,'left',true,72)
    text('★'.repeat(d.stars)+'☆'.repeat(3-d.stars),104,y+22,18,wine,'left',true,65)
    text(d.quick?'装饰练习':'+'+d.coinsEarned+' 本单金币',296,y+22,14,green,'right',true,119)
    u.pic('/images/lemon.jpg',306,y+1,45,45)
    text('✦',306,y+8,11,'#be8a40')
    box(23,y+50,344,.8,0,'#dcba80')
    const rows=d.scoreDetails.filter(i=>i.deduction)
    const summary=rows.slice(0,4).map(i=>i.label+' −'+i.deduction).join('   ')
    const more=rows.length>4?' 等 '+rows.length+' 项':''
    text(summary?summary+more:'配方和装饰都符合要求',195,y+65,12,summary?'#87492e':green,'center',true,342)
    note(d.quick?'装饰练习只保存作品，不计金币':(d.starterBonus?'初始奖励 +'+d.starterBonus+' 金币  ':'')+(d.leveledUp?'升级到 Lv.'+d.level+'！':'已计入店铺评分'),y+84)
    button(20,y+97,350,32,'累计 '+d.totalCoins+' 金币     ·     评分详情  ›','onOpenScore',{},'dark')
    row(y+142,36,[['再接一单','onNextOrder',{},'main'],['去商城','onGoShop']])
  }
}
module.exports={head,controls}
