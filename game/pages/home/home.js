const checkpoints = require('../../core/checkpoint.js')
const { wx, getApp, Page } = require('../../runtime/platform.js')
const storage = require('../../core/storage.js')
const app = getApp()
const book=require('../../runtime/souvenir.js')
const orders=require('../../core/orders.js')
const {native}=require('../../runtime/platform.js')

Page({
  data: {
    coins: 0,
    level: 1,
    completedOrders: 0,
    totalCakes: 0, averageScore: '暂无', shopRating: '暂无', ratingCount: 0,
    starterRewardNotice: false
  },

  onShow() {
    if(wx.awaitingEntry)return
    const save = storage.ensureStarterReward(app.globalData.save || storage.load())
    const notice = storage.consumeStarterNotice(save)
    app.globalData.save = notice.save
    let resume = !!wx.progress?.current().order
    try {
      resume = resume || !!checkpoints.active(app.globalData.save)
    } catch (error) {}
    book.mark(wx,'open')
    if(wx.invitation)book.mark(wx,'received')
    const history=book.read(wx,'letters',[])
    this.setData({
      history,agenda:require('../../core/letters.js').agenda(history),
      connected:!!wx.progress,resume, album:book.read(wx,'album',[]),settings:book.read(wx,'settings',{}),
      draft:!!book.read(wx,'practice',null),panel:wx.invitation?'invite':'',theme:wx.invitation,answer:'',
      menu:(!wx.progress||wx.progress.choices)&&!resume?orders.menu(save).map(o=>({...o,cost:orders.budget(o,save).reserve})):[],
      coins: save.coins || 0,
      starterRewardNotice: notice.show,
      level: save.level || 1,
      completedOrders: save.completedOrders || 0,
      totalCakes: Math.max(save.totalCakes || 0, save.completedOrders || 0),
      ratingCount: save.ratingCount || 0,
      averageScore: save.ratingCount ? (save.totalScore / save.ratingCount).toFixed(1) : '暂无',
      shopRating: save.ratingCount ? (save.totalScore / save.ratingCount / 20).toFixed(2) : '暂无'
    })
    wx.invitation=null
    clearTimeout(this.rewardTimer)
    if (notice.show) this.rewardTimer = setTimeout(() => this.onDismissReward(), 4500)
  },

  onDismissReward() {
    clearTimeout(this.rewardTimer)
    this.setData({ starterRewardNotice: false })
  },

  onHide() { this.onDismissReward() },
  onUnload() { clearTimeout(this.rewardTimer) },

  localNext(){
    if(!wx.progress)return
    wx.confirm({title:'下次打开使用本机进度？',content:'仅下一次冷启动使用独立本机进度。云端订单保留，两个进度不会合并。',success:r=>{
      if(!r.confirm)return
      try{native.setStorageSync('maoyu_next_local_v3',true);wx.showToast({title:'下次重新启动将使用本机进度'})}
      catch(e){wx.showToast({title:'设置保存失败，请稍后重试'})}
    }})
  },
  reviewPolicy(){
    wx.confirm({title:'重新选择隐私设置？',content:'下次启动会先显示协议，可选择不同意。已保存的进度不会清除。',success:r=>{
      if(!r.confirm)return
      try{native.removeStorageSync('maoyu_policy_20261214_v3');wx.showToast({title:'下次启动将重新询问'})}
      catch(e){wx.showToast({title:'设置保存失败'})}
    }})
  },
  showPanel(e){
    const panel=e.currentTarget.dataset.panel
    if(panel==='album')book.mark(wx,'album')
    this.setData({panel,index:0,cut:false,counts:book.read(wx,'counts',{})})
  },
  frame(){
    const album=this.data.album.slice(),index=this.data.index
    album[index]={...album[index],frame:!album[index].frame}
    if(book.save(wx,'album',album))this.setData({album})
  },
  story(e){
    if(this.data.resume)return this.goKitchen()
    if(this.data.draft)return this.practice()
    const {id,chapter}=e.currentTarget.dataset
    wx.navigateTo({url:'/pages/kitchen/kitchen?practice=1&story='+id+'&chapter='+chapter})
  },
  flip(e){this.setData({index:e.currentTarget.dataset.index,cut:false})},
  cut(){book.mark(wx,'cut');this.setData({cut:!this.data.cut})},
  guess(e){this.setData({answer:e.currentTarget.dataset.value})},
  settings(e){
    const key=e.currentTarget.dataset.key
    const settings={...this.data.settings,[key]:this.data.settings[key]===false}
    if(book.save(wx,'settings',settings))this.setData({settings})
  },
  shareWork(){book.mark(wx,'shareTap');book.share(native,this.data.album[this.data.index],title=>wx.showToast({title}))},
  practice(){
    if(this.data.resume)return this.goKitchen()
    wx.navigateTo({url:'/pages/kitchen/kitchen?practice=1'})
  },
  choose(e){
    if(this.data.resume)return this.goKitchen()
    this.goKitchen(null,e.currentTarget.dataset.index)
  },
  goKitchen(e,choice) {
    const go=()=>{if(!this._hidden)wx.navigateTo({ url: '/pages/kitchen/kitchen'+(choice==null?'':'?choice='+choice) })}
    if(wx.progress)return wx.progress.begin(this,go,choice)
    go()
  },

  goShop() {
    if(wx.progress?.busy)return wx.showToast({title:'进度同步中，请稍候'})
    wx.navigateTo({ url: '/pages/shop/shop' })
  }
})
