const { wx } = require('../runtime/platform.js')
const { CATALOG, ownedItems, getItem, stockCount } = require('./catalog.js')
const { ART_LAYOUT, normalizeArtPositions, canPlaceArt, findAvailableArtPosition } = require('./decor-positions.js')
// 本机模式专用。云模式只发送操作，不上传本机存档。
const KEY = 'cake_studio_save_v1'

const DEFAULT_SAVE = {
  coins: 0,
  level: 1,
  exp: 0,
  unlocked: ['base_round', 'cream_vanilla'],
  completedOrders: 0,
  bestScore: 0,
  totalCakes: 0,
  ratingCount: 0,
  totalScore: 0,
  starterRewardClaimed: false,
  starterRewardNotice: false,
  soundOn: true,
  quality: 'auto',
  owned: [],
  inventory: {},
  envOn: {},
  artPositions: {}
}

function normalize(raw = {}) {
  const data = Object.assign({}, DEFAULT_SAVE, raw)
  data.unlocked = Array.isArray(data.unlocked) ? data.unlocked.slice() : DEFAULT_SAVE.unlocked.slice()
  data.owned = Array.isArray(data.owned) ? data.owned.slice() : []
  data.inventory = Object.fromEntries(CATALOG.filter(item => item.cat === 'filling').map(item => [item.key, stockCount(data, item.key)]))
  data.completedOrders = Math.max(0, Math.floor(Number(data.completedOrders) || 0))
  data.totalCakes = Math.max(data.completedOrders, Math.floor(Number(data.totalCakes) || 0))
  data.ratingCount = Math.max(0, Math.min(data.completedOrders, Math.floor(Number(data.ratingCount) || 0)))
  data.totalScore = Math.max(0, Math.min(data.ratingCount * 100, Number(data.totalScore) || 0))
  data.envOn = Object.assign({}, data.envOn)
  data.artPositions = normalizeArtPositions(data.artPositions)
  return data
}

function environmentOptions(snapshot) {
  return ownedItems(snapshot, 'env').map(({ key, name, image }) => ({
    key, name, image, on: !!(snapshot.envOn && snapshot.envOn[key])
  }))
}

function toggleEnvironment(snapshot, key) {
  const item = environmentOptions(snapshot).find(option => option.key === key)
  if (!item) return null
  const next = { ...snapshot, envOn: { ...snapshot.envOn, [key]: !item.on } }
  return save(next,{kind:'toggle',key}) ? next : null
}

function setArtPosition(snapshot, key, x, y, wallId = 'back') {
  if (!ART_LAYOUT[key] || !(snapshot.owned || []).includes(key)) return { error: '请先购买这幅挂画' }
  const positions = normalizeArtPositions(snapshot.artPositions)
  const occupied = (snapshot.owned || []).filter(item => ART_LAYOUT[item])
  if (!canPlaceArt(key, x, y, positions, occupied, wallId)) return { error: '这里放不下挂画，请选墙面空白处' }
  const point = wallId === 'back' ? { x, y } : { x, y, wallId }
  const next = { ...snapshot, artPositions: { ...positions, [key]: point } }
  return save(next,{kind:'move',key,x,y,wallId}) ? { save: next } : { error: '位置未保存，请重试' }
}

const STARTER_REWARD = 1000

function withStarterReward(snapshot) {
  if (!(snapshot.completedOrders >= 1) || snapshot.starterRewardClaimed) {
    return { save: snapshot, amount: 0 }
  }
  return {
    save: { ...snapshot, coins: snapshot.coins + STARTER_REWARD, starterRewardClaimed: true, starterRewardNotice: true },
    amount: STARTER_REWARD
  }
}

function ensureStarterReward(snapshot) {
  const reward = withStarterReward(snapshot)
  if (reward.amount && save(reward.save)) return reward.save
  return snapshot
}

function consumeStarterNotice(snapshot) {
  if (!snapshot.starterRewardNotice) return { save: snapshot, show: false }
  const next = { ...snapshot, starterRewardNotice: false }
  // 展示时就消费通知，不依赖用户点「知道了」。金币领取标记不变。
  save(next)
  return { save: next, show: true }
}

function load() {
  if(wx.progress)return wx.progress.current().save
  try {
    const raw = wx.getStorageSync(KEY)
    if (!raw) return normalize()
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw
    return ensureStarterReward(normalize(data))
  } catch (e) {
    return normalize()
  }
}

function save(data,action) {
  if(wx.progress)return !!action && wx.progress.store(data,action)
  try {
    wx.setStorageSync(KEY, JSON.stringify(data))
    return true
  } catch (e) {
    return false
  }
}

// Coins and inventory or permanent ownership are saved in one write.
function purchase(snapshot, key) {
  const item = getItem(key)
  if (!item) return { error: '找不到这件商品' }
  if (item.cat !== 'filling' && snapshot.owned.includes(key)) return { save: snapshot }
  if (snapshot.coins < item.price) return { error: '还差 ' + (item.price - snapshot.coins) + ' 金币' }
  const next = { ...snapshot, coins: snapshot.coins - item.price, owned: [...new Set(snapshot.owned.concat(key))] }
  if (item.cat === 'filling') next.inventory = { ...snapshot.inventory, [key]: stockCount(snapshot, key) + 2 }
  if (item.cat === 'env') {
    next.envOn = { ...snapshot.envOn, [key]: true }
    if (ART_LAYOUT[key]) {
      const positions = normalizeArtPositions(snapshot.artPositions)
      const point = findAvailableArtPosition(key, positions, next.owned.filter(other => ART_LAYOUT[other]))
      if (!point) return { error: '墙面放不下这幅画，请先调整现有挂画' }
      next.artPositions = { ...positions, [key]: point }
    }
  }
  return save(next,{kind:'buy',key}) ? { save: next } : { error: '购买没存上，请再试一次' }
}

// Deduct each paid filling once at successful settlement, even when used in both layers.
function consumeFillings(snapshot, fruitLayers, decorationCounts = {}) {
  const used = new Set()
  for (const layer of [...(fruitLayers || []), decorationCounts]) {
    for (const key of Object.keys(layer || {})) if (layer[key] > 0 && getItem(key)?.cat === 'filling') used.add(key)
  }
  const inventory = { ...snapshot.inventory }
  for (const key of used) {
    const count = stockCount(snapshot, key)
    if (!count) return { error: getItem(key).name + '库存不足，请补货后出品' }
    inventory[key] = count - 1
  }
  return { save: { ...snapshot, inventory } }
}

function reset() {
  if(wx.progress)return wx.progress.current().save
  try {
    wx.removeStorageSync(KEY)
  } catch (e) {}
  return normalize()
}

module.exports = { purchase, consumeFillings, load, save, reset, DEFAULT_SAVE, environmentOptions, toggleEnvironment, setArtPosition, STARTER_REWARD, withStarterReward, ensureStarterReward, consumeStarterNotice }
