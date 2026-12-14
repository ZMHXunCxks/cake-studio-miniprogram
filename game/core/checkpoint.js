// 断点与主存档分开存放。订单数随主存档、奖励、库存一起写入，写入成功后旧断点自然失效。
const { wx } = require('../runtime/platform.js')
const KEY = 'cake_studio_checkpoint'

function parse(raw) {
  if (!raw) return null
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch (e) { return null }
}

function active(save) {
  const data = wx.progress ? wx.progress.current().checkpoint : parse(wx.getStorageSync(KEY))
  if (!data || !data.phase || data.phase === 'result') return null
  if (data.completedAtStart === undefined) return data
  return data.completedAtStart === save.completedOrders ? data : null
}

function write(data, save) {
  if(wx.progress)return wx.progress.savePoint(data,save)
  wx.setStorageSync(KEY, JSON.stringify({ ...data, completedAtStart: save.completedOrders }))
}

function prepareSettlement(save) {
  try {
    const data = active(save)
    // 兼容早期小游戏断点。只在首次结算之前补齐版本信息，读取首页不改写。
    if (data && data.completedAtStart === undefined) write(data, save)
    return true
  } catch (e) {
    // 无法确认旧断点状态时保留当前订单，不扣货也不发奖。
    return false
  }
}

module.exports = { active, write, prepareSettlement }
