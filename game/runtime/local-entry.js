function explain(error,opening){
 if(error?.message==='保留本机记录')return '已保留未同步的进度'
 const messages={
   INIT:'微信云服务启动失败，请重新进入',
   TIME:'读取超时，请切换网络后重试',
   READ:'读取失败，请检查网络后重试',
   EMPTY:'云端没有返回存档，请重试',
   AUTH:'微信身份验证失败，请重新进入',
   DATA:'云端进度不完整，请稍后重试',
   CACHE:'本机读取失败，请重新打开微信',
   DISK:'保存失败，请检查手机可用空间',
   FORMAT:'本机记录异常，请保留缓存',
   OLDER:'云端进度较旧，已保留本机记录',
   HOME:'首页加载失败，请重新进入',
   SYNC:'同步未完成，请保留缓存并重试'
 }
 const code=error?.entryCode||(opening?'HOME':'SYNC')
 return messages[code]+' · '+code+(error?.wxCode?' '+error.wxCode:'')
}
const POLICY='maoyu_policy_20261214_v3'
const NEXT='maoyu_next_local_v3'
const docs=[
 ['用户协议','欢迎来到猫语蛋糕 DIY 店。这里的金币和材料仅在游戏内使用，不可兑换现金。请独立制作、文明题字，只分享有权分享的内容。请勿篡改数据或冒用他人身份。测试服务可能调整或暂停。可随时退出。遇到问题，请用微信右上角菜单反馈。'],
 ['隐私说明','同意后，测试云函数通过微信身份区分账号，保存订单、工序、余额、库存、设备随机标记和同步记录，用于换机恢复与去重。不会索取手机号、头像或昵称。作品、草稿和最近 28 个活跃日的去重操作记录仅留在本机。主动分享只发送预设主题。清除本机数据会丢失未同步内容。云记录保留至测试结束清理或核实删除申请，查询、更正、删除可经微信菜单反馈。'],
 ['儿童保护','未满十四周岁，请由监护人陪同阅读并决定是否使用。请不要在题字中填写真实姓名、地址、学校或联系方式。监护人可通过微信右上角菜单反馈，申请停止处理、查询或删除相关记录。不同意时可直接退出。']
]
module.exports=function entry(wx,refresh,activate){
 let open=true,loading=false,notice='',page='policy',session=null,doc=-1
 const cloudAvailable=!!wx.cloud?.callFunction&&require('./cloud-config.js').enabled&&wx.getAccountInfoSync?.()?.miniProgram?.envVersion!=='release'
 let agreed=false
 try{agreed=wx.getStorageSync(POLICY)===true}catch(e){}
 function update(next,msg=''){page=next;notice=msg;loading=false;refresh()}
 function begin(){
   if(loading||!open)return
   loading=true;notice='';refresh()
   const accept=()=>{
     if(!loading||!open)return
     try{wx.setStorageSync(POLICY,true)}catch(e){}
     agreed=true
     return connect()
   }
   const deny=()=>{agreed=false;update('policy','微信确认未完成，尚未读取进度')}
   try{
     if(!wx.getPrivacySetting)return accept()
     wx.getPrivacySetting({success(res){
       if(!res.needAuthorization)return accept()
       if(!wx.requirePrivacyAuthorize)return deny()
       try{wx.requirePrivacyAuthorize({success:accept,fail:deny})}catch(e){deny()}
     },fail:deny})
   }catch(e){deny()}
 }
 async function connect(){
   if(!cloudAvailable)return update('cover')
   try{
     if(wx.getStorageSync(NEXT)===true){
       wx.removeStorageSync(NEXT)
       return update('cover')
     }
   }catch(e){}
   try{
     session=await require('./cloud-sync.js')(wx,refresh,()=>{notice='正在重试连接…';refresh()})
     update('cover')
   }catch(e){update('error',explain(e,false))}
 }
 function enter(){
   if(!open||loading||!agreed)return
   try{activate(session);open=false;refresh()}
   catch(e){session?.close();session=null;update('error',explain(e,true))}
 }
 function draw(u){
   const {box,text,wrap,button,pic,colors:{cream,wine,ink,green,muted,paper},T,B,H}=u
   const y=Math.max(T,(B+T-403)/2)
   box(0,0,390,H,0,cream)
   if(page==='cover'){
     const base=Math.min(B-196,Math.max(B-278,532+(T-42)*.7))
     box(0,0,390,base+12,0,'#f3bf81')
     pic('/images/welcome.jpg',0,0,390,base+14,true)
     text('猫语蛋糕',21,Math.max(T+18,base*.16),34,'#532d21','left',true,166,'serif')
     text('D I Y   店',23,Math.max(T+18,base*.16)+36,17,wine,'left',true)
     box(0,base-7,390,H-base+14,25,cream)
     u.checks(base+10)
     const a=base+(B-base)/2
     text('今天，给谁做一块蛋糕？',195,a-51,19,ink,'center',true)
     button(26,a-15,338,55,'开始做蛋糕',enter,{},'main',19)
     text(session?'微信已连接  ·  '+session.label():'本机进度  ·  仅保存在此设备',195,a+71,13,green,'center',true)
     return
   }
   pic('/images/welcome.jpg',0,0,390,H,true);box(0,0,390,H,0,'rgba(54,25,14,.56)')
   box(18,y+4,354,400,21,'#62331a88');box(18,y,354,400,21,cream,'#dbab76')
   if(doc>=0){
     text(docs[doc][0],195,y+42,21,ink,'center',true)
     wrap(docs[doc][1],42,y+87,304,14,ink,10,22)
     if(doc===1&&wx.openPrivacyContract)button(39,y+299,312,35,'查看微信平台隐私指引',()=>wx.openPrivacyContract({fail:()=>wx.showToast?.({title:'平台指引暂不可用',icon:'none'})}),{},'bare')
     button(39,y+340,312,43,'返回',()=>{doc=-1;refresh()},{},'dark')
     return
   }
   const c=u.c
   box(151,y+19,88,88,44,paper,'#edc592')
   c.save();c.beginPath();c.arc(195,y+63,40,0,Math.PI*2);c.clip()
   pic('/images/lemon.jpg',155,y+23,80,80);c.restore()
   text(page==='error'?'还没找回进度':page==='local'?'使用本机进度？':'开店前，先读一封短信',195,y+131,20,ink,'center',true)
   if(loading){text(notice||'正在确认，请稍候…',195,y+224,15,green,'center');return}
   const policy=page==='policy'
   wrap(policy?(cloudAvailable?'同意后，我们会用微信身份找回游戏进度。无需提供手机号、昵称或头像。未成年人请和监护人一起阅读。':'此版本使用本机进度，无需提供手机号、昵称或头像。未成年人请和监护人一起阅读。'):'本机和微信进度分开保存，不会合并。下次打开时可重新连接微信。',43,y+174,306,15,ink,4,23)
   if(policy){
     docs.forEach(([name],i)=>button(38+i*105,y+255,102,38,name,()=>{doc=i;refresh()},{},'bare',14))
     button(39,y+328,127,47,'暂不同意',()=>{try{wx.removeStorageSync(POLICY)}catch(e){}update('policy','未读取进度，可关闭或重新选择')})
     button(175,y+328,176,47,'同意并继续',begin,{},'main',16)
   }else{
     button(36,y+322,143,46,page==='local'?'返回':'用本机进度',()=>update(page==='local'?'error':'local'))
     button(189,y+322,165,46,page==='local'?'确认使用本机':'重试',page==='local'?()=>update('cover'):begin,{},'main',15)
   }
   text(notice,195,y+306,12,wine,'center',true,312)
 }
 if(agreed)Promise.resolve().then(begin)
 return {draw,get open(){return open},get cloudLabel(){return session?.label()},hide(){},resume(){if(open)refresh()}}
}
