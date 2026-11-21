// 全局入口：只负责读存档和放全局数据，不做耗时初始化（保证启动速度）
const storage = require('./core/storage.js')

App({
  globalData: {
    save: null,
    version: '0.2.9'
  },

  onLaunch() {
    this.globalData.save = storage.load()
  }
})
