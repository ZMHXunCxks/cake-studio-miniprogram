const storage = require('../../core/storage.js')
const app = getApp()

Page({
  data: {
    coins: 0,
    level: 1,
    completedOrders: 0,
    totalCakes: 0, averageScore: '暂无', shopRating: '暂无', ratingCount: 0,
    version: '',
    starterRewardNotice: false
  },

  onShow() {
    const save = storage.ensureStarterReward(app.globalData.save || storage.load())
    const notice = storage.consumeStarterNotice(save)
    app.globalData.save = notice.save
    let resume = false
    try {
      const saved = wx.getStorageSync('cake_studio_checkpoint')
      const checkpoint = typeof saved === 'string' ? JSON.parse(saved) : saved
      resume = !!checkpoint?.phase && checkpoint.phase !== 'result'
    } catch (error) {}
    this.setData({
      resume,
      coins: save.coins || 0,
      starterRewardNotice: notice.show,
      level: save.level || 1,
      completedOrders: save.completedOrders || 0,
      totalCakes: Math.max(save.totalCakes || 0, save.completedOrders || 0),
      ratingCount: save.ratingCount || 0,
      averageScore: save.ratingCount ? (save.totalScore / save.ratingCount).toFixed(1) : '暂无',
      shopRating: save.ratingCount ? (save.totalScore / save.ratingCount / 20).toFixed(2) : '暂无',
      version: (app.globalData && app.globalData.version) || ''
    })
    clearTimeout(this.rewardTimer)
    if (notice.show) this.rewardTimer = setTimeout(() => this.onDismissReward(), 4500)
  },

  onDismissReward() {
    clearTimeout(this.rewardTimer)
    this.setData({ starterRewardNotice: false })
  },

  onHide() { this.onDismissReward() },
  onUnload() { clearTimeout(this.rewardTimer) },

  goKitchen() {
    wx.navigateTo({ url: '/pages/kitchen/kitchen' })
  },

  goShop() {
    wx.navigateTo({ url: '/pages/shop/shop' })
  }
})
