// 本机收藏按身份分区，只存六张小图；从不写到云端队列。
const key=(wx,name)=>'lemon/v1/'+wx.scope+'/'+name
function read(wx,name,fallback){
  try{return JSON.parse(wx.getStorageSync(key(wx,name)))??fallback}catch(e){return fallback}
}
function save(wx,name,value){
  try{wx.setStorageSync(key(wx,name),JSON.stringify(value));return true}
  catch(e){wx.showToast({title:'空间不足，未能保存本机'+(name==='album'?'作品':'记录')});return false}
}
// 同一设备分区、同一天、同一动作只记一次。只保留最近 28 个活跃日。
function mark(wx,action,date=new Date()){
  try{
    const day=[date.getFullYear(),date.getMonth()+1,date.getDate()].join('-')
    const log=read(wx,'counts',{})
    if(log[day]?.includes(action))return
    log[day]=[...(log[day]||[]),action]
    wx.setStorageSync(key(wx,'counts'),JSON.stringify(Object.fromEntries(Object.entries(log).slice(-28))))
  }catch(e){}
}
function card(pg){
  const {order,score,rosetteCount}=pg.data
  const items=(pg.decoGroup?.children||[]).filter(i=>i.userData.isDecoration)
  const fruit=items.map(i=>pg.data.decoOptions.find(o=>o.key===i.userData.type)?.name).find(Boolean)
  const layers=(pg.fruitLayers||[]).map(layer=>order.fillings.filter(f=>layer[f.key]>0).map(f=>f.name).join('、')||'原味奶油')
  const reply=pg.quick?(fruit?'谢谢你的'+fruit+'！我把第一块留给了新邻居。':'这 '+rosetteCount+' 朵花真漂亮，我想把它摆在窗边。'):
    fruit?'我最喜欢这份'+fruit+'，给你也留了一块！':
    layers[0]!=='原味奶油'?'切开就能看见'+layers[0]+'，好香呀！':'这 '+rosetteCount+' 朵花真漂亮，下午茶就选它啦。'
  return {id:Date.now(),title:order.title,score,reply:order.chapter===1?'邻居收到了回礼，还约我们明天喝茶！':order.chapter===2?'四朵花，刚好一人两朵。下回再一起烤吧！':reply,story:order.story,chapter:order.chapter,quick:!!pg.quick,layers,
    colours:['fill1','fill2','coat'].map(k=>pg.data.creamColors?.find(c=>c.key===pg.creamLayers?.[k])?.value||0xfff5dc)}
}
function collect(wx,work){
  const list=read(wx,'album',[])
  const next=[work,...(Array.isArray(list)?list:[]).filter(c=>c.id!==work.id)].slice(0,6)
  if(!save(wx,'album',next))return false
  mark(wx,work.quick?'quickDone':'fullDone')
  const history=read(wx,'letters',[])
  if(work.story&&history.length===work.chapter&&history.length<3){
    history.push(work.story)
    save(wx,'letters',history)
  }
  return true
}
function sound(native,wx,kind){
  try{
    const opts=read(wx,'settings',{})
    if(opts.haptic!==false)native.vibrateShort?.({type:'light',fail(){}})
    if(opts.sound===false||!native.createInnerAudioContext)return
    const audio=native.createInnerAudioContext()
    let done=false
    const stop=()=>{if(!done){done=true;audio.destroy()}}
    audio.onEnded(stop);audio.onError(stop);setTimeout(stop,2500)
    audio.obeyMuteSwitch=true;audio.volume=.42;audio.src='images/'+kind+'.wav';audio.play()
  }catch(e){}
}
function share(native,work,notify){
  if(!native.shareAppMessage)return notify('当前环境不支持转发')
  const theme=work.layers.some(s=>/莓/.test(s))?'berry':work.layers.some(s=>s!=='原味奶油')?'mix':'milk'
  try{native.shareAppMessage({title:'柠檬给你留了块蛋糕，猜猜是什么夹心？',query:'lemon='+theme,
    imageUrl:'images/home-bg.jpg',fail:()=>notify('转发未完成，作品仍在本机')})}catch(e){notify('无法打开分享')}
}
module.exports={mark,read,save,card,collect,sound,share}
