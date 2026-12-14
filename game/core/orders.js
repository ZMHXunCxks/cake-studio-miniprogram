const { CATALOG, CREAM_COLORS, BASE_FRUITS, getItem, stockCount } = require('./catalog.js')

const SIMPLE_BALANCE = 180
const wishes = ['生日快乐', '天天开心', '心想事成', '岁岁平安']
const pick = (items, random) => items[Math.min(items.length - 1, Math.floor(random() * items.length))]
const requested = order => (order.fillings || []).concat(order.decorations || [])

// 只用于新抽的订单。旧单 normalizeOrder 保留已经保存的 title 和配料。
const STYLES = [
  { title: '奥利奥可可蛋糕', fillings: ['oreo', 'chocolate'] },
  { title: '抹茶椰香蛋糕', fillings: ['matcha', 'coconut'] },
  { title: '芝士莓果蛋糕', fillings: ['cheese', 'cranberry', 'blueberry'] },
  { title: '棉花糖莓莓蛋糕', fillings: ['marshmallow', 'strawberry', 'jam'] },
  { title: '蔓莓椰香蛋糕', fillings: ['cranberry', 'coconut', 'pineapple'] },
  { title: '奥利奥芝士蛋糕', fillings: ['oreo', 'cheese', 'cookie'] },
  { title: '抹茶红莓蛋糕', fillings: ['matcha', 'cranberry'] },
  { title: '芒果芝士蛋糕', fillings: ['mango', 'cheese', 'pudding'] },
  { title: '蜜桃棉花糖蛋糕', fillings: ['peach', 'marshmallow', 'kiwi'] },
  { title: '香蕉可可蛋糕', fillings: ['banana', 'chocolate'] }
]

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
  result.fillingText = fillings.length ? '每层适量放' + fillings.map(item => item.name).join('、') : '原味奶油夹心，不加配料'
  result.decorationText = decorations.length ? decorations.map(item => item.name + '×' + item.count).join('、') : '满足花数后，水果随意摆'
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
  let style
  if (coins >= SIMPLE_BALANCE) {
    const ingredient = key => getItem(key) || BASE_FRUITS.find(item => item.key === key)
    const available = STYLES.filter(recipe => recipe.fillings.reduce((sum, key) => sum + cost(ingredient(key)), 0) <= budget)
    style = pick(available, random)
    if(!style)return createOrder({...save,coins:0},random)
    style.fillings.forEach((key, index) => add(fillings, ingredient(key), style.fillings.length === 2 || index === 0 ? 2 : 1))
    if (coins >= 500) {
      // 款名只绑定夹心；沿用全部顶饰的抽取规则，已购的旧商品仍能接单使用。
      const choices = CATALOG.filter(item => item.cat === 'deco' && cost(item) <= budget)
      if (choices.length) add(decorations, pick(choices, random), 1)
    } else if (random() > .5) decorations.push({ key: 'candle', name: '蜡烛', count: 2 })
  }
  const cream = coins < SIMPLE_BALANCE ? CREAM_COLORS[0] : pick(CREAM_COLORS, random)
  return normalizeOrder({
    version: 2, title: style ? style.title : '普通奶油蛋糕',
    fruit: fillings[0]?.key || 'plain', fruitName: fillings.map(item => item.name).join('、') || '原味奶油',
    fillings, decorations, rosettes: coins < SIMPLE_BALANCE ? 2 : 4,
    cream: cream.key, creamName: cream.name, wish: pick(wishes, random)
  })
}

function budget(order,save){
  const items=order?missingItems(order,save):[]
  const reserve=items.reduce((sum,it)=>sum+it.price,0)
  return {reserve,free:save.coins-reserve,items}
}
// 以已完成单数轮换菜单。服务器按原始存档重新计算两项，客户端不能填写价格。
function menu(save){
  const n=save.completedOrders||0
  const choices=[]
  for(let i=0;i<STYLES.length&&choices.length<2;i++){
    const style=STYLES[(n*2+i+1)%STYLES.length]
    const fillings=style.fillings.map(key=>{
      const {name}=getItem(key)||BASE_FRUITS.find(f=>f.key===key)
      return {name,key,count:1}
    })
    const cream=CREAM_COLORS[(i+n)%CREAM_COLORS.length]
    const candidate=normalizeOrder({version:2,title:style.title,fillings,decorations:[],rosettes:4,
      fruit:fillings[0].key,fruitName:fillings.map(f=>f.name).join('、'),cream:cream.key,creamName:cream.name,wish:wishes[(n+i)%4]})
    if(budget(candidate,save).free>=0)choices.push(candidate)
  }
  while(choices.length<2){
    const i=choices.length
    const cream=CREAM_COLORS[i]
    choices.push(normalizeOrder({...createOrder({coins:0},()=>0),title:cream.name+'小圆糕',cream:cream.key,creamName:cream.name,wish:wishes[(n+i)%4]}))
  }
  return choices
}
module.exports = { menu,budget,createOrder, normalizeOrder, missingItems, materialValue, SIMPLE_BALANCE }
