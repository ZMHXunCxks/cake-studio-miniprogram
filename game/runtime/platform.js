const native = wx
const screen = native.createCanvas()
const pages = [], definitions = {}
let app, display, registering, asleep = false
const top = () => pages[pages.length - 1]
const storageKey = key => 'maoyu_game_v1:' + key
function offscreen({width=1,height=1}={}) {
  // 微信小游戏的后续 createCanvas 调用产生离屏画布。
  const c = native.createCanvas()
  c.width = width
  c.height = height
  return c
}
function windowInfo() {
  return native.getWindowInfo ? native.getWindowInfo() : native.getSystemInfoSync()
}
let packageReady
function loadStoreImages() {
  if (!packageReady) {
    packageReady=new Promise((resolve,reject)=>{
      native.loadSubpackage({
        name:'storeImages',success:resolve,
        fail:err=>reject(Error('商城图片加载失败 '+(err.errMsg||'')))
      })
    }).catch(err=>{packageReady=null;throw err})
  }
  return packageReady
}
const api = {
  loadStoreImages,
  confirm(opts){if(native.showModal)return native.showModal(opts);opts.success({confirm:true})},
  get scope(){return api.progress?'wx-'+api.progress.scope:'local'},
  feedback(kind){require('./souvenir.js').sound(native,api,kind)},
  getWindowInfo: windowInfo,
  getSystemInfoSync: () => native.getSystemInfoSync ? native.getSystemInfoSync() : windowInfo(),
  getFileSystemManager: () => native.getFileSystemManager(),
  createOffscreenCanvas: offscreen,
  createImage: () => native.createImage(),
  getStorageSync: key => native.getStorageSync(storageKey(key)),
  setStorageSync: (key,value) => native.setStorageSync(storageKey(key),value),
  removeStorageSync: key => native.removeStorageSync(storageKey(key)),
  showToast: options => display.toast(options.title,options.duration),
  navigateTo: opts => open(opts,'push'),
  redirectTo: opts => open(opts,'replace'),
  reLaunch: opts => open(opts,'reset'),
  navigateBack: () => back(),
  previewImage: opts => display.photo(opts)
}
function register(name) {
  if (!definitions[name]) {
    registering=name
    switch(name) {
      case 'home': require('../pages/home/home.js'); break
      case 'shop': require('../pages/shop/shop.js'); break
      case 'preview': require('../pages/kitchen/preview.js'); break
      case 'kitchen': require('../pages/kitchen/kitchen.js'); break
      default: throw Error('未知场景 '+name)
    }
    registering=null
  }
  return definitions[name]
}
function make(name) {
  const def=register(name)
  const page={ ...def, name, display, data:JSON.parse(JSON.stringify(def.data)), surfaces:{}, scroll:{},
    setData(patch,cb) {
      if(this._disposed)return
      const changed=patch.phase&&patch.phase!==this.data.phase
      Object.assign(this.data,patch)
      if((changed||patch.decoCount!=null||patch.rosetteCount!=null||patch.wishApplied||patch.fruitCount!=null)&&name==='kitchen'&&this.data.ready&&!this.preloading){
        clearTimeout(this.cloudTimer)
        this.cloudTimer=setTimeout(()=>{if(!this._disposed&&top()===this)this.saveCheckpoint()},450)
      }
      if(top()===this) display.invalidate()
      if(cb)Promise.resolve().then(()=>{if(!this._disposed)cb.call(this)})
    },
    layoutQuery() {
      const list=[]
      return {
        in(){return this}, select(id){list.push(id);return this},
        node(){return this}, fields(){return this}, boundingClientRect(){return this},
        exec: cb => {
          const values=list.map(id=>{
            if(id.startsWith('#tex-'))return {node:page.surfaces[id]||(page.surfaces[id]=offscreen())}
            if(id==='.order-line'||id==='.order-paper')return display.rectFor(id)
            return {node:screen,...display.viewport(page)}
          })
          Promise.resolve().then(()=>cb(values))
        }
      }
    }
  }
  return page
}
// 每个商城只持有一个试摆场景。列表与试摆来回切换时暂停绘制，退出商城时释放。
function releaseTrial(shop){
  if(shop?.name!=='shop')return
  clearTimeout(shop.warmTimer)
  shop.request=null
  const trial=shop.trial
  shop.trial=null
  if(trial&&!trial._disposed)dispose(trial)
}
function prepareTrial(shop){
  if(shop.trial)return shop.trial
  const trial=make('preview')
  trial._hidden=true
  shop.trial=trial
  trial.preparation=trial.initPreview().then(()=>{
    if(shop.trial!==trial||shop._disposed||trial._disposed)return
    if(!trial.prepared){
      const reason=trial.data.error||'试摆准备失败，请重新点选商品'
      const requested=!!shop.request
      releaseTrial(shop)
      shop.setData({preparingKey:''})
      if(requested&&top()===shop)display.toast(reason)
      return
    }
    enterTrial(shop)
  })
  return trial
}
function enterTrial(shop){
  const trial=shop.trial,request=shop.request
  if(!trial?.prepared||!request||asleep||top()!==shop||shop._disposed)return
  shop.request=null
  shop.setData({preparingKey:''})
  try{
    trial.onLoad(request.params)
  }catch(e){
    releaseTrial(shop)
    console.error('试摆切换失败',e)
    request.opts.fail?.(e)
    return
  }
  hide()
  pages.push(trial)
  show(trial)
  request.opts.success?.()
}
function requestTrial(shop,params,opts){
  clearTimeout(shop.warmTimer)
  shop.request={params,opts}
  const trial=prepareTrial(shop)
  if(trial.prepared)enterTrial(shop)
  else shop.setData({preparingKey:params.key})
}
function dispose(page) {
  if(page._disposed)return
  if(page.name==='shop')releaseTrial(page)
  try { page.onUnload?.() } finally {
    page._disposed=true
    for (const c of Object.values(page.surfaces)) {c.width=1;c.height=1}
    page.surfaces={}
  }
}
function hide() {
  display.cancelInput()
  top()?.onHide?.()
}
// 首页只准备静态三维资源。真正进入时才读取订单断点、生成订单、开启渲染循环。
let waitingRoom=null,warmTimer=null,hiddenAt=0
const ROOM_GRACE=30000
function discardRoom(){
  clearTimeout(warmTimer)
  if(!waitingRoom)return
  const unused=waitingRoom
  waitingRoom=null
  unused.dispose()
  unused.surfaces={}
}
function scheduleRoom(){
  clearTimeout(warmTimer)
  warmTimer=setTimeout(()=>{
    if(asleep||top()?.name!=='home'||waitingRoom)return
    const pg=waitingRoom=make('kitchen')
    pg.preloading=true
    pg.preparation=pg.initGL().then(()=>{
      pg.warmReady=!pg._disposed&&!pg.data.error
      if(!pg.warmReady&&waitingRoom===pg)discardRoom()
    })
  },0)
}
function show(page,opts) {
  display.enter()
  if(opts)page.onLoad?.(opts)
  page.onShow?.()
  if(opts)page.onReady?.()
  if(page.name==='home'&&!api.awaitingEntry)scheduleRoom()
  if(page.name==='shop'&&opts)display.ui.warmStore()
  if(page.name==='shop'&&!page.trial){
    clearTimeout(page.warmTimer)
    page.warmTimer=setTimeout(()=>{
      if(top()===page&&!page._disposed&&!asleep)prepareTrial(page)
    },35)
  }
  display.invalidate()
}
function open(opts,mode) {
  const [path,query='']=opts.url.split('?'),name=path.split('/').pop()
  const params={}
  for(const pair of query.split('&'))if(pair){
    const [k,v]=pair.split('=')
    params[k]=decodeURIComponent(v||'')
  }
  if(name==='preview'&&mode==='push'&&top()?.name==='shop'){
    return requestTrial(top(),params,opts)
  }
  let next
  if(name==='kitchen'&&waitingRoom){
    next=waitingRoom;waitingRoom=null;next.preloading=false
  } else discardRoom()
  try{next=next||make(name)}catch(e){if(opts.fail){opts.fail(e);return}throw e}
  if(top())hide()
  if(mode==='replace'&&pages.length)dispose(pages.pop())
  if(mode==='reset')while(pages.length)dispose(pages.pop())
  pages.push(next)
  show(next,params)
  // 冷进入先响应点击，避免模型解码期间首页按钮看似无效。已预热则直接切三维。
  if(name==='kitchen'&&!next.warmReady&&!next.data.ready&&!asleep)display.present(next)
  opts.success?.()
}
function back() {
  if(pages.length<2)return
  hide()
  const left=pages.pop()
  if(top().name==='shop'&&top().trial===left&&left.prepared&&!left.data.error){
    left.clearSelection()
  }else{
    if(top().trial===left)top().trial=null
    dispose(left)
  }
  show(top())
}
function start(d) {
  display=d
  require('../app.js')
  if(!native.labSkipEntry){
    api.awaitingEntry=true
    display.ui.entry=require('./local-entry.js')(native,()=>display.invalidate(),cloud=>{
      const previous=app.globalData.save
      try{
        api.progress=cloud
        if(cloud)app.globalData.save=cloud.current().save
        else app.onLaunch()
        api.awaitingEntry=false
        top().onShow()
        scheduleRoom()
      }catch(e){
        api.progress=null
        api.awaitingEntry=true
        app.globalData.save=previous
        throw e
      }
    })
  }else app.onLaunch()
  function invitation(options){
    const value=options?.query?.lemon
    if(['milk','berry','mix'].includes(value))api.invitation=value
  }
  invitation(native.getLaunchOptionsSync?.())
  open({url:'home'},'reset')
  function resumeProgress(){
    if(!api.progress||asleep)return
    if(top()?.name!=='home')return api.progress.flush()
    api.progress.refreshHome(save=>{
      app.globalData.save=save
      if(!asleep)top()?.onShow?.()
    })
  }
  native.onNetworkStatusChange?.(event=>{if(event.isConnected)resumeProgress()})
  // 先发起压缩资源异步读取，主页空闲时再构建场景。
  setTimeout(()=>{
    if(asleep)return
    require('../pages/kitchen/core/fixed-pixels.js').preload()
    require('../pages/kitchen/core/canvas-image.js').prefetch()
    require('../pages/kitchen/core/kitchen-assets.js').prefetchTemplate().catch(err=>console.warn(err.message))
  },0)
  native.onHide(()=>{
    if(asleep)return
    asleep=true
    display.ui.entry?.hide()
    if(top()?.name==='shop'){
      top().cancelTrial()
      if(!top().trial?.prepared)releaseTrial(top())
    }
    // 微信短暂切出时保留已就绪的空厨房，不提前接单，超时或内存告警则释放。
    hiddenAt=Date.now()
    if(top()?.name==='home'&&waitingRoom?.warmReady){
      clearTimeout(warmTimer)
      warmTimer=setTimeout(discardRoom,ROOM_GRACE)
    }else discardRoom()
    hide()
    api.progress?.flush()
    display.pause()
  })
  native.onShow(options=>{
    invitation(options)
    if(!asleep)return
    asleep=false
    if(waitingRoom&&Date.now()-hiddenAt>=ROOM_GRACE)discardRoom()
    display.resume()
    display.ui.entry?.resume()
    top()?.onShow?.()
    resumeProgress()
    if(!api.awaitingEntry&&top()?.name==='home')scheduleRoom()
  })
  native.onWindowResize?.(()=>{display.resize();top()?.onResize?.()})
  native.onMemoryWarning?.(()=>{
    discardRoom()
    require('../pages/kitchen/core/kitchen-assets.js').clearTemplate()
    if(top()?.name==='shop'){
      top().cancelTrial()
      releaseTrial(top())
    }
  })
}
module.exports={screen,native,offscreen,wx:api,top,back,start,
  App: obj=>{app=obj},Page: def=>{definitions[registering]=def},
  getApp:()=>app,getCurrentPages:()=>pages.slice()}
