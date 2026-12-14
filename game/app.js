const { App } = require('./runtime/platform.js')
// 全局入口：只负责读存档和放全局数据，不做耗时初始化（保证启动速度）
const storage = require('./core/storage.js')

App({
  globalData: {
    save: null,
    version: '2.4.0-rc.4'
  },

  onLaunch() {
    this.globalData.save = storage.load()
  }
})
