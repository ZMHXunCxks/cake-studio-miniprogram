module.exports=function dialogs(u,page,l){
  const d=page.data
  if(!d.orderDetailsOpen&&!d.scoreDetailsOpen&&!d.pendingMaterial&&!d.resultModalOpen)return
  const {T,B,H,box,text,wrap,row,button}=u
  u.meter=null
  u.hits=[]
  const order=d.orderDetailsOpen,score=d.scoreDetailsOpen,ask=d.pendingMaterial
  const {ink,muted,green,wine,cream}=u.colors
  if(!order&&!score&&!ask){
    const y=B-192
    box(0,y,390,H-y,22,cream,'#c88655')
    u.pic('/images/lemon.jpg',16,y+13,49,49)
    text('柠檬的回信   ·   '+d.score+' 分',78,y+23,16,green,'left',true)
    text(d.work?.reply||'谢谢你的蛋糕！',78,y+47,13,ink,'left',false,292)
    text(d.quick?'装饰练习  ·  不消耗材料，不发金币':'报价 '+d.quotedCoins+'   实收 +'+d.coinsEarned+(d.starterBonus?'   开店礼 +'+d.starterBonus:'')+'   余额 '+d.totalCoins,195,y+78,13,wine,'center',true,360)
    row(y+98,35,[[d.cut?'看原作':'看切面','showCut'],['评分详情','onOpenScore'],['分享猜夹心','shareWork']])
    row(y+141,41,[['欣赏蛋糕','onCloseResultModal',{},'dark'],['回店选下一单','onGoHome',{},'main']])
    if(d.cut&&d.work){
      const h=Math.min(260,y-T-18),a=y-h-9
      box(16,a,358,h,16,cream,'#ce905a')
      text('柠檬的切面笔记',195,a+24,15,green,'center',true)
      require('./store.js').layers(u,d.work,a+45,h-79)
    }
    return
  }
  const h=Math.min(B-T-24,order?440:score?496:ask?201:325),y=T+(B-T-h)/2
  box(0,0,390,H,0,'rgba(36,23,14,.62)')
  u.add(0,0,390,H,score?'onCloseSheet':null)
  box(26,y+6,338,h,18,'#26150750')
  box(26,y,338,h,18,cream,'#d39c79')
  u.add(26,y,338,h,null)
  if(ask){
    text('买'+ask.name+'？',195,y+38,22,ink,'center',true)
    text(ask.price+' 金币  ·  现有 '+ask.balance+' 金币',195,y+80,16,muted,'center')
    text(ask.consumable?'本次购买 2 份，每张蛋糕用 1 份':'购买后永久拥有',195,y+111,13,muted,'center')
    row(y+h-57,39,[['先不买','onCancelPurchase'],['确认购买','onConfirmPurchase',{},'main']],43,304)
    return
  }
  if(order){
    u.rects['.order-paper']={left:26,top:y,width:338,height:h}
    const o=d.order
    text('蛋糕订做单',195,y+33,23,ink,'center',true,252,u.hand||'serif')
    u.light=true;button(311,y+12,39,39,'×','onCloseSheet',{},'bare',24);u.light=false
    text(o.title,195,y+72,18,'#954d30','center',true,301,u.hand||'serif')
    const lines=[['奶油',d.quick?'已经帮你抹好奶油，直接挤花吧。':'前两层自由配色，外层用'+d.coatName+'，顶面和侧面合计覆盖 80% 可抹平'],['夹心',o.fillingText + (o.fillings?.length ? '，用量随意' : '')],['奶油花',o.rosettes+' 朵'],['顶饰',o.decorationText],['写字','「'+o.wish+'」']]
    u.scroll('order',39,y+95,312,h-179,253,true,off=>{
      let at=y+95-off
      for(const [label,value] of lines){
        box(46,at,296,1,0,'#d6bd8c')
        text(label,48,at+20,13,muted,'left',true)
        wrap(value,111,at+20,227,14,ink,3,18)
        at+=label==='奶油'?63:47
      }
    })
    text(d.quick?'装饰练习 · 不扣材料，不发金币':'约定报酬　'+o.quote+' 金币',195,y+h-63,16,green,'center',true)
    if(d.missingCost)button(45,y+h-45,300,34,'还缺'+d.missingNames+' · 去商城 ›','onGoShop',{},'main')
    else button(45,y+h-45,300,34,'继续制作','onCloseSheet',{},'main')
    return
  }
  if(score){
    text('这份蛋糕的评价',195,y+31,18,ink,'center',true)
    button(310,y+11,40,40,'×','onCloseSheet',{},'bare',22)
    wrap(d.rewardReason,195,y+64,296,13,muted,2,18,'center')
    u.scroll('score',41,y+101,307,h-168,d.scoreDetails.length*74,true,off=>{
      d.scoreDetails.forEach((i,j)=>{
        const t=y+101+j*74-off
        box(46,t,296,1,0,'#e2c1a7')
        text(i.label,48,t+18,14,ink,'left',true)
        text(i.earned+' / '+i.max+(i.deduction?' （扣 '+i.deduction+' 分）':''),340,t+18,13,i.deduction?wine:green,'right',true)
        wrap(i.reason,48,t+41,289,12,muted,2,16)
      })
    })
    button(44,y+h-55,302,40,'继续营业','onCloseSheet',{},'main')
    return
  }

}
