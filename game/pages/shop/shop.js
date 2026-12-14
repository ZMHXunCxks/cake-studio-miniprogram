const { wx, getApp, Page } = require('../../runtime/platform.js')
const storage = require('../../core/storage.js')
const { CATALOG, CAT_NAMES, getItem, stockCount } = require('../../core/catalog.js')

const app = getApp()
function reserve(save){
  const order=wx.progress?.current().order||require('../../core/checkpoint.js').active(save)?.order
  return require('../../core/orders.js').budget(order,save)
}

Page({
  data: {
    coins: 0,
    tab: 'filling', preparingKey:'',
    tabs: Object.keys(CAT_NAMES).map(key => ({ key, name: CAT_NAMES[key] })),
    items: [],
    level: 1
  },

  onShow() {
    this.cancelTrial()
    this.refresh()
  },

  refresh() {
    const save = app.globalData.save || storage.load()
    app.globalData.save = save
    this.setData({ coins: save.coins, level: save.level, reserved:reserve(save).reserve })
    this.buildList(this.data.tab)
  },

  buildList(tab) {
    const save = app.globalData.save
    const items = CATALOG.filter((i) => i.cat === tab).map((i) => ({
      key: i.key,
      name: i.name,
      desc: i.desc,
      price: i.price,
      image: i.image,
      owned: i.cat === 'filling' ? stockCount(save, i.key) > 0 : save.owned.indexOf(i.key) >= 0,
      quantity: i.cat === 'filling' ? stockCount(save, i.key) : 0,
      consumable: i.cat === 'filling',
      // 店铺布置和顶饰永久拥有，夹心按库存可用。
      envOn: i.cat === 'env' ? !!save.envOn[i.key] : false,
      isEnv: i.cat === 'env',
      affordable: save.coins >= i.price
    }))
    this.setData({ items })
  },

  cancelTrial(){
    this.request=null
    if(this.data.preparingKey)this.setData({preparingKey:''})
  },

  onTab(e) {
    this.cancelTrial()
    const tab = e.currentTarget.dataset.key
    if (!CAT_NAMES[tab]) return
    this.setData({ tab })
    this.buildList(tab)
  },

  onPreviewImage(e) {
    this.cancelTrial()
    const item = getItem(e.currentTarget.dataset.key)
    if (!item) return
    wx.previewImage({ current: item.image, urls: this.data.items.map(product => product.image) })
  },

  onTry(e) {
    const item = getItem(e.currentTarget.dataset.key)
    if (!item || this.data.preparingKey===item.key) return
    wx.navigateTo({
      url: '/pages/kitchen/preview?key=' + item.key,
      fail: () => {
        this.cancelTrial()
        wx.showToast({ title: '试摆未打开，请再点一次', icon: 'none' })
      }
    })
  },

  onBuy(e) {
    this.cancelTrial()
    const key = e.currentTarget.dataset.key
    const item = getItem(key)
    if (!item || (item.cat !== 'filling' && app.globalData.save.owned.includes(key)) || this._buying) return
    const b=reserve(app.globalData.save)
    if(!b.items.some(i=>i.key===key)&&b.free<item.price&&b.reserve)
      return wx.showToast({title:'本单还需 '+b.reserve+' 金币，先买 '+b.items.map(i=>i.name).join('、')})
    this._buying = true
    setTimeout(() => { this._buying = false }, 600)
    const result = storage.purchase(app.globalData.save, key)
    if (result.error) return wx.showToast({ title: result.error, icon: 'none' })
    app.globalData.save = result.save
    this.refresh()
    wx.showToast({ title: '已买好' + item.name, icon: 'success' })
  },

  onToggleEnv(e) {
    this.cancelTrial()
    const key = e.currentTarget.dataset.key
    const next = storage.toggleEnvironment(app.globalData.save, key)
    if (next) {
      app.globalData.save = next
      this.refresh()
    }
  }
})
