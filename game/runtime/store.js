function layers(u,work,y,h){
  const {box,text,colors:{ink,muted}}=u
  const cream=i=>'#'+(Number(work.colours[i])||0xfff5dc).toString(16).padStart(6,'0')
  const step=Math.min(33,h/6)
  box(38,y,312,step*5.6,10,cream(2),'#b99366')
  for(let i=0;i<3;i++){
    box(44,y+step*(.4+2*i),300,step,4,'#e6a95a')
    for(let j=0;j<17;j++)box(52+j*17,y+step*(.8+2*i)+(j%3)*2,4,3,2,'#fbd79a')
    if(i===2)continue
    const layer=work.layers[1-i]
    box(44,y+step*(1.4+2*i),300,step,2,cream(1-i))
    for(let j=0;j<13;j++)if(layer!=='原味奶油')box(50+j*23,y+step*(1.52+2*i),16,step*.68,7,/莓/.test(layer)?'#c74843':/抹茶/.test(layer)?'#769557':'#986132')
    box(85,y+step*(1.46+2*i),220,step*.88,8,'#fff8e9ed')
    text((2-i)+' 层  ·  '+layer,195,y+step*(1.91+2*i),12,ink,'center',true,208)
  }
  text('按本单用料绘制  ·  切面示意',195,y+step*5.6+20,12,muted,'center')
}
function home(u,d){
  const {box,text,nav,pic,T,B,H,button,colors:{ink,cream,wine,green,paper,muted}}=u
  const list=Array.isArray(d.album)?d.album:[],work=list[d.index||0],span=B-T
  nav('猫语蛋糕 DIY 店',false)
  box(0,T,390,H-T,0,cream)
  const close=()=>button(19,B-58,352,46,'回到店里','showPanel',{panel:''},'dark',15)
  if(d.panel){
    const y=T+42
    text(({letters:'柠檬的信箱',stats:'本机试玩记录',invite:'柠檬的来信',settings:'店铺设置',album:'我的作品册',menu:'今天，想做哪一款？'})[d.panel],195,y,22,ink,'center',true)
    if(d.panel==='letters'){
      const {recipes}=require('../core/letters.js')
      const {stage,letter,theme,week}=d.agenda
      const compact=span<590
      const unit=compact?128:151
      text('故事 '+stage+' / 3     ·     本周主题 '+(week+1)+' / 4',195,y+34,13,green,'center',true)
      const line=(a,head,body,choices,chapter)=>{
        box(15,a,360,unit-8,15,paper,'#d5b17e')
        text(head,31,a+23,16,wine,'left',true,324)
        text(body,31,a+49,13,ink,'left',false,326)
        const width=332/choices.length
        choices.forEach((id,i)=>button(31+i*width,a+unit-63,width-6,41,recipes[id][0],'story',{id,chapter},i?'dark':'main',14))
      }
      if(d.draft){
        text('上一封邀请还有装饰没完成，先把它送出去吧。',195,y+119,14,ink,'center')
        button(40,y+157,310,47,'继续装饰','practice',{},'main')
      }else{
        const replay=stage===3
        const previous=stage?recipes[d.history[stage-1]]?.[0]:''
        line(y+58,replay?'重读第一封 · 相遇':'第 '+(stage+1)+' 封 · '+letter[0],stage===2?'上次的'+previous+'很受欢迎！再做四朵花吧。':letter[1],letter[2],replay?-1:stage)
        const old=list.find(w=>w.story&&recipes[w.story])
        const picks=week===3&&old?[old.story,old.story==='snow'?'peach':'snow']:theme[2]
        line(y+58+unit,'本周 · '+theme[0],theme[1],picks,-1)
      }
      if(!compact)text('装饰邀请只留作品，不消耗金币和库存。',195,y+74+unit*2,12,muted,'center')
    }else if(d.panel==='stats'){
      const counts=Object.values(d.counts||{})
      text('最近 28 个活跃日 · 每种操作每天只记一次',195,y+36,13,muted,'center')
      ;[['open','打开店铺'],['quickStart','开始装饰'],['quickDone','完成装饰'],['fullStart','开始烘焙'],['fullDone','完成烘焙'],['album','翻看作品'],['cut','看切面'],['shareTap','点击分享'],['received','从来信进入']].forEach(([key,name],i)=>{
        const a=y+75+i*Math.min(41,(span-202)/9)
        text(name,42,a,14,ink)
        text(counts.filter(day=>day.includes(key)).length+' 天',344,a,15,green,'right',true)
        box(42,a+14,304,1,0,'#e7cbb1')
      })
    }else if(d.panel==='invite'){
      pic('/images/lemon.jpg',143,y+34,104,104)
      text('猜猜朋友留给你的是哪一款夹心？',195,y+170,16,ink,'center')
      const names={milk:'原味奶油',berry:'莓果夹心',mix:'缤纷夹心'}
      const options=d.theme==='mix'?['mix','berry']:['milk','berry']
      options.forEach((value,i)=>button(30+i*170,y+210,160,46,names[value],'guess',{value},'main'))
      if(d.answer){
        text((d.answer===d.theme?'猜对啦！':'揭晓啦！')+names[d.theme],195,y+292,17,green,'center',true)
        layers(u,{colours:[],layers:[names[d.theme],names[d.theme]]},y+294,Math.max(44,Math.min(128,span-456)))
      }
    }else if(d.panel==='settings'){
      ;[['sound','动作音效'],['haptic','轻触振动']].forEach(([key,t],i)=>button(30,y+50+i*65,330,46,t+'   ·   '+(d.settings[key]===false?'关':'开'),'settings',{key},'dark',15))
      text('完成 '+d.completedOrders+' 单    ·    口碑 '+d.shopRating+'    ·    均分 '+d.averageScore,195,y+195,15,ink,'center',true)
      text('作品只存在这台设备，最多保留最近 6 张。',195,y+230,13,muted,'center')
      text('切换账号或本机进度后会分开显示。',195,y+255,13,muted,'center')
      button(30,y+280,d.connected?152:330,39,'本机试玩记录','showPanel',{panel:'stats'})
      if(d.connected)button(191,y+280,169,39,'下次仅用本机进度','localNext')
      button(30,y+325,330,39,'下次启动重新阅读协议','reviewPolicy',{},'bare')
    }else if(d.panel==='menu'){
      text('余额 '+d.coins+' 金币  ·  已扣除库存能抵用的部分',195,y+38,13,muted,'center')
      d.menu.forEach((item,index)=>{
        let a=y+62+index*148
        box(19,a,352,141,18,paper,'#d9b68a')
        text(item.title,36,a+28,18,ink,'left',true)
        text(item.fillingText,36,a+58,13,muted,'left',false,312)
        text('缺料 '+item.cost+'  ·  报价 '+item.quote,36,a+101,14,green,'left',true)
        button(232,a+81,121,43,'接这单','choose',{index},'main',15)
      })
    }else if(work){
      const h=Math.min(355,span-345),a=y+36+h
      if(!d.cut){
        box(14,y+28,362,h+8,14,work.frame?'#264b40':'#f8d1a2')
        button(279,y-14,94,35,work.frame?'奶油相框':'松绿相框','frame',{},'dark',12)
      }
      if(d.cut)layers(u,work,y+44,h-30)
      else if(work.image)pic(work.image,18,y+32,354,h)
      else text('这张卡只保存了制作记录',195,y+32+h/2,15,muted,'center')
      text(work.title+'   ·   '+work.score+' 分',195,a+24,18,ink,'center',true)
      text(work.reply,195,a+56,13,muted,'center',false,334)
      list.forEach((it,index)=>button(195-list.length*25+index*50,a+85,45,34,''+(index+1),'flip',{index},it===work?'dark':''))
      button(20,B-117,165,44,d.cut?'看原作':'看看切面','cut',{},'dark')
      button(195,B-117,175,44,'分享猜夹心','shareWork',{},'main')
    }else text('交付后，你的第一件作品会留在这里。',195,y+166,15,muted,'center')
    close();return
  }
  const h=Math.min(370,Math.max(340,span*.47)),y=B-h
  box(0,T,390,y-T+20,0,'#ab7045')
  pic('/images/home-bg.jpg',0,T,390,y-T+20,true)
  box(11,T+9,252,31,15,'#234335ea')
  text('Lv.'+d.level+'    '+d.coins+' 金币    ·    '+(u.entry?.cloudLabel||'本机进度'),137,T+25,13,paper,'center',true,237)
  if(!d.resume&&d.agenda)button(232,y-47,144,36,'柠檬来信  '+d.agenda.stage+'/3','showPanel',{panel:'letters'},'dark',13)
  box(0,y,390,H-y,23,cream);u.checks(y+14)
  const title=d.resume?'接着做上次的蛋糕':work?'橱窗里的新作品':d.completedOrders?'欢迎回到店里':'柠檬的第一封邀请'
  pic('/images/lemon.jpg',20,y+32,54,54)
  text(title,88,y+47,17,green,'left',true,200)
  text(d.resume?'进度还在，回来就能接着做。':work?(list.length>=3?'新品试吃会 · 来换一种花型吧！':'想试试另一种口味吗？'):d.completedOrders?'今天要做点什么呢？':'想给新搬来的邻居送一份甜点。',88,y+73,13,ink,'left',false,251)
  button(300,y+34,73,35,'设置','showPanel',{panel:'settings'},'bare')
  const a=B-168
  box(20,y+96,350,a-y-106,13,paper,'#e0ba96')
  const q=(y+86+a)/2
  if(work?.image&&!d.resume)pic(work.image,26,y+99,71,a-y-112,true)
  else pic('/images/order-cake.png',26,y+98,71,a-y-110)
  text(d.resume?'进行中  ·  优先续单':work?work.title:d.completedOrders?'已完成 '+d.completedOrders+' 单':'草莓见面礼',109,q-11,16,ink,'left',true,246)
  text(d.resume?'保留原配方和材料':work?work.score+' 分  ·  '+(list.length>=3?'甜点收藏家':list.length>=2?'回礼小能手':'初见纪念')+'  ·  '+list.length+' / 6':d.completedOrders?'店铺口碑 '+d.shopRating+'  ·  均分 '+d.averageScore:'挤两朵花，摆水果，写上「天天开心」',109,q+12,12,wine,'left',false,245)
  const returning=work||d.completedOrders>0
  const next=d.menu?.length&&returning?'showPanel':'goKitchen'
  button(19,a,352,50,d.resume?'继续做蛋糕':returning?(d.menu?.length?'挑选下一单':'接一张完整订单'):d.draft?'继续装饰小蛋糕':'先装饰一块小蛋糕',d.resume?'goKitchen':returning?next:'practice',{panel:'menu'},'main',17)
  if(!d.resume)button(19,a+57,352,39,returning?(d.draft?'继续装饰练习':'再装饰一块小蛋糕'):'我想从称料开始  ›',returning?'practice':'goKitchen',{},'bare',15)
  else text('已经接下的订单不会被新邀请覆盖',195,a+78,13,muted,'center')
  button(19,B-60,169,43,'材料商城','goShop',{},'dark',15)
  button(199,B-60,172,43,'作品册  ·  '+list.length,'showPanel',{panel:'album'},'',15)
}
function shop(u,d){
  const {nav,pic,box,text,wrap,row,scroll,button,H,T,B}=u
  nav('材料商城')
  pic('/store-images/bakery-walnut-background.jpg',0,T,390,H-T,true)
  box(0,T,390,H-T,0,'#29190fa8')
  text('材料商城',14,T+24,20,'#ffefd3','left',true)
  text('金币  '+d.coins,373,T+24,15,'#ffde99','right',true)
  row(T+46,37,d.tabs.map(i=>[i.name,'onTab',{key:i.key},i.key===d.tab?'main':'']))
  wrap(d.reserved?'为当前订单预留 '+d.reserved+' 金币，可自由使用 '+Math.max(0,d.coins-d.reserved)+' 金币。':'点图片看大图。夹心每次购买 2 份，每做一张蛋糕用 1 份；顶饰和布置永久拥有。',14,T+101,364,12,'#fff5de',2,17)
  const y=T+136
  scroll('shop-'+d.tab,0,y,390,B-y,d.items.length*123,true,offset=>{
    d.items.forEach((item,i)=>{
      const top=y+i*123-offset
      if(top>B||top+120<y)return
      const k={key:item.key}
      box(11,top,368,114,14,'#fff7e8fa','#d8a488')
      box(20,top+14,82,86,10,'#82705b')
      pic(item.image,22,top+16,78,82)
      u.add(15,top+6,91,102,'onPreviewImage',k)
      text(item.name,111,top+24,15,u.colors.ink,'left',true,137)
      wrap(item.desc,111,top+46,136,11.5,u.colors.muted,2,16)
      const sub=item.consumable?'库存 '+item.quantity+' 份 · 每张用 1 份':item.owned?(item.isEnv?(item.envOn?'已布置在厨房里':'已撤下'):'已解锁，制作时可选'):''
      text(sub,111,top+91,11,u.colors.green,'left',true,134)
      button(254,top+15,115,36,d.preparingKey===item.key?'正在准备…':item.isEnv?'放进厨房看看':'放在蛋糕上看看','onTry',k,'dark',12)
      if(item.consumable||!item.owned)button(254,top+61,115,38,item.price+' 金币'+(item.consumable?' / 2 份':''),'onBuy',k,item.affordable?'main':'',12)
      else if(item.isEnv)button(254,top+61,115,38,item.envOn?'撤下':'布置','onToggleEnv',k,'main')
      else text('已拥有',311,top+80,13,u.colors.green,'center',true)
    })
    if(!d.items.length)text('这个分类暂时没有商品',195,y+45,14,'#fff','center')
  })
}
function walls(u,d,y){
  u.row(y,30,['左墙','正墙','右墙','背墙'].map((t,i)=>[t,'onWallTab',{wall:i},d.wallIndex===i+1?'active':'']))
}
function previewHead(u,d,l){
  if(d.environment)walls(u,d,l.top-35)
}
function preview(u,d,l){
  const {text,pic,row,scroll,button,box}=u
  u.checks(l.y,3)
  let y=l.y+8
  const env=d.environment,s=d.selected
  const actions=[['复位视角','onResetView']]
  if(env){
    actions.push([d.placed?'撤下对比':'摆上看看','onToggleArt'])
    if(d.movable)actions.push([d.artMoving?'完成':'改位置','onToggleArtMove',{},d.artMoving?'main':''])
  }else actions.push(['撤销','onUndo'],['清空 '+d.count+' 件','onClear'])
  row(y,31,actions);y+=36
  const angles=[['正面','front'],['左侧','left'],['右侧','right'],env?['全景','wide']:['顶面','top']]
  if(env)angles.push(['全屋','room'])
  row(y,29,[...angles.map(([t,k])=>[t,'onPresetView',{view:k},d.viewPreset===k?'active':'']),['放大','onZoom',{zoom:'in'}],['缩小','onZoom',{zoom:'out'}]],10,370,4)
  y+=35
  pic(s.image,12,y,49,48);u.add(12,y,49,48,'onPhoto')
  text(s.name+'  ·  '+s.price+' 金币',69,y+10,14,u.colors.ink,'left',true)
  text(s.desc,69,y+31,11,u.colors.muted,'left',false,305)
  text(env?(d.movable?'拖动画框改位置，拖动空白处转视角。':'用按钮调整视角。'):'点蛋糕放材料，单指拖动换角度，双指缩放。',195,y+55,11,u.colors.muted,'center')
  y+=67
  if(s.cat==='filling'){
    row(y,30,[['试夹心','onLayer',{layer:'yes'},d.layer?'active':''],['试顶面','onLayer',{layer:'no'},!d.layer?'active':'']]);y+=35
  }
  if(!env){
    // 一格放一枚色点和独立的名称，九色共用可滑动的横排。
    const pitch=88
    scroll('preview-colors',9,y,372,34,pitch*d.colors.length,false,offset=>{
      d.colors.forEach((option,i)=>{
        const x=10+i*pitch-offset
        if(x+pitch<9||x>381)return
        const selected=option.key===d.cream
        button(x,y,82,30,'','onColor',{key:option.key},selected?'active':'')
        box(x+8,y+8,14,14,7,option.css,'#9b825f')
        text(option.name,x+51,y+15,13,selected?u.colors.paper:u.colors.ink,'center',selected,52)
      })
    })
    y+=35
  }
  scroll('preview-'+s.cat,9,y,372,64,d.options.length*83,false,offset=>{
    d.options.forEach((v,i)=>{
      const x=11+i*83-offset
      if(x>381||x<-72)return
      button(x,y,78,59,'','onSelect',{key:v.key},s.key===v.key?'active':'')
      pic(v.image,x+20,y+2,38,36)
      text(v.name,x+39,y+47,11,s.key===v.key?u.colors.paper:u.colors.ink,'center',false,73)
    })
  })
  button(12,y+68,366,33,'›  返回商城  ·  试摆免费，保留原来的订单','onBack',{},'dark')
}
module.exports={layers,home,shop,preview,previewHead,walls}
