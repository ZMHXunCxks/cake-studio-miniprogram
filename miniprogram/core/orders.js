const { CATALOG, CREAM_COLORS, BASE_FRUITS, getItem, stockCount } = require('./catalog.js')

const SIMPLE_BALANCE = 180
const wishes = ['生日快乐', '天天开心', '心想事成', '岁岁平安']
const pick = (items, random) => items[Math.min(items.length - 1, Math.floor(random() * items.length))]
const requested = order => (order.fillings || []).concat(order.decorations || [])

function materialValue(order) {
  return [...new Set(requested(order).map(item => item.key))]
    .reduce((sum, key) => sum + (getItem(key)?.price || 0), 0)
}

function missingItems(order, save = {}) {
  const owned = save.owned || []
  return [...new Set(requested(order).map(item => item.key))]
    .map(getItem).filter(item => item && (item.cat === 'filling' ? stockCount(save, item.key) === 0 : !owned.includes(item.key)))
}

function normalizeOrder(order) {
  if (!order) return order
  const fillings = order.fillings || (order.fruit === 'plain' ? [] : [{ key: order.fruit, name: order.fruitName, count: 4 }])
  const decorations = order.decorations || []
  const result = { ...order, fillings, decorations, rosettes: order.rosettes == null ? 4 : order.rosettes }
  result.materialValue = materialValue(result)
  result.quote = 240 + Math.ceil(result.materialValue * 1.25)
  result.fillingText = fillings.length ? fillings.map(item => item.name + '×' + item.count).join('、') + ' / 每层' : '原味奶油夹心，不加配料'
  result.decorationText = decorations.length ? decorations.map(item => item.name + '×' + item.count).join('、') : '只挤奶油花，不加顶饰'
  result.title = order.title || (fillings.length ? '定制蛋糕' : '普通奶油蛋糕')
  return result
}

function createOrder(save = {}, random = Math.random) {
  const coins = Math.max(0, Number(save.coins) || 0)
  const owned = save.owned || []
  let budget = coins
  const fillings = [], decorations = []
  const cost = item => (item.cat === 'filling' ? stockCount(save, item.key) > 0 : owned.includes(item.key)) ? 0 : (item.price || 0)
  const add = (list, item, count) => { list.push({ key: item.key, name: item.name, count }); budget -= cost(item) }
  if (coins >= SIMPLE_BALANCE) {
    const candidates = BASE_FRUITS.concat(CATALOG.filter(item => item.cat === 'filling'))
    const first = pick(candidates.filter(item => cost(item) <= budget), random)
    add(fillings, first, 4)
    if (coins >= 800 && random() > .45) {
      const second = pick(candidates.filter(item => item.key !== first.key && cost(item) <= budget), random)
      if (second) { fillings[0].count = 2; add(fillings, second, 2) }
    }
    if (coins >= 500) {
      const choices = CATALOG.filter(item => item.cat === 'deco' && cost(item) <= budget)
      if (choices.length) add(decorations, pick(choices, random), 1)
    } else if (random() > .5) decorations.push({ key: 'candle', name: '蜡烛', count: 2 })
  }
  const cream = coins < SIMPLE_BALANCE ? CREAM_COLORS[0] : pick(CREAM_COLORS, random)
  return normalizeOrder({
    version: 2, title: coins < SIMPLE_BALANCE ? '普通奶油蛋糕' : decorations.length ? '主题定制蛋糕' : '水果夹心蛋糕',
    fruit: fillings[0]?.key || 'plain', fruitName: fillings.map(item => item.name).join('、') || '原味奶油',
    fillings, decorations, rosettes: coins < SIMPLE_BALANCE ? 2 : 4,
    cream: cream.key, creamName: cream.name, wish: pick(wishes, random)
  })
}

module.exports = { createOrder, normalizeOrder, missingItems, materialValue, SIMPLE_BALANCE }
