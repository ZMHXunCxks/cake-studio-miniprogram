const { normalizeOrder } = require('./orders.js')
const { getItem, BASE_FRUITS } = require('./catalog.js')

const nameOf = key => getItem(key)?.name || BASE_FRUITS.find(item => item.key === key)?.name || (key === 'candle' ? '蜡烛' : key)
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

// 接单要求与实际落料分开记录。小幅称量误差、轻微消泡、合格抹面不扣分。
function evaluateCake(input) {
  const order = normalizeOrder(input.order)
  const details = []
  const add = (key, label, max, loss, reason) => {
    const deduction = Math.round(clamp(loss, 0, max))
    details.push({ key, label, max, earned: max - deduction, deduction, reason: deduction ? reason : '符合要求，未扣分' })
  }
  // 称料阶段已经硬校验过可接受区间。兼容旧断点里分蛋后归零的已确认鸡蛋。
  const errors = (input.recipe || []).map(item => {
    const eggs=item.key==='eggs'
    const amount=eggs && item.confirmed && item.poured===0 ? item.target : item.poured
    const allowance=eggs ? 0 : Math.max(item.tol||0,item.target*.15)
    return {name:item.name,error:Math.max(0,Math.abs(amount-item.target)-allowance)/Math.max(1,item.target)}
  })
  const excess = errors.reduce((sum,item)=>sum+item.error,0)/Math.max(1,errors.length)
  add('recipe','称量配比',20,excess*32,errors.filter(item=>item.error>0).map(item=>item.name+'用量偏差较大').join('；'))
  const defoam = Math.max(0, input.defoam || 0)
  add('craft','搅拌与蓬松度',20,(defoam-25)*.25,'翻拌消泡 '+Math.round(defoam)+'%，下次可以再慢一点')
  add('coat', '奶油抹面', 15, Math.max(0, 85 - (input.coverage == null ? 0 : input.coverage)) * .3, '抹面覆盖 ' + Math.round(input.coverage || 0) + '%，还有部分没有抹匀')
  const fillingReasons = []
  let fillingLoss = 0
  for (let layer = 0; layer < 2; layer++) {
    const actual = input.fruitLayers?.[layer] || {}
    for (const item of order.fillings) {
      if (!(actual[item.key] > 0)) {
        fillingLoss += 3
        fillingReasons.push('第' + (layer + 1) + '层漏放了' + item.name)
      }
    }
    const extra = Object.keys(actual).filter(key => actual[key] > 0 && !order.fillings.some(item => item.key === key))
    if (extra.length) { fillingLoss += 2; fillingReasons.push('第' + (layer + 1) + '层多放了' + extra.map(nameOf).join('、')) }
  }
  add('filling', '夹心要求', 15, fillingLoss, fillingReasons.join('；'))
  const missingCream = ['fill1', 'fill2', 'coat'].filter(key => !input.creamLayers?.[key])
  add('cream', '奶油分层', 10, missingCream.length * 3.34, '有' + missingCream.length + '层未完成奶油')
  let decoLoss = 0
  const decoReasons = [], actual = input.decorationCounts || {}
  for (const item of order.decorations) {
    const missing = Math.max(0, item.count - (actual[item.key] || 0))
    if (missing) { decoLoss += 5; decoReasons.push(item.name + '少了' + missing + '件') }
  }
  // 满足指定顶饰后允许自由加量和点缀。多摆不会增加奖励。
  if ((input.rosettes || 0) < order.rosettes) { decoLoss += 3; decoReasons.push('奶油花少于' + order.rosettes + '朵') }
  add('decoration', '顶面装饰', 10, decoLoss, decoReasons.join('；'))
  const simplify = text => String(text || '').toLowerCase().replace(/[\s!！,，.。?？~～、·❤♥♡✦☆★]/g, '')
  const wish=simplify(input.wish),requested=simplify(order.wish)
  const wishLoss=!requested || wish.includes(requested) ? 0 : wish ? 2 : 5
  add('wish','祝福文字',10,wishLoss,wish?'已经写了祝福，客人原话是「'+order.wish+'」':'下次试试写上「'+order.wish+'」')
  const score = details.reduce((sum, row) => sum + row.earned, 0)
  const correct = !missingCream.length && !decoLoss && fillingLoss<=2 && wishLoss<=2
  const successful = correct && score >= 75
  const coins = successful
    ? Math.max(order.materialValue + 80, Math.round(order.quote * (.65 + .35 * score / 100)))
    : Math.max(40, Math.round(order.quote * Math.pow(score / 100, 2) * .68))
  return { score, stars: score >= 80 ? 3 : score >= 60 ? 2 : 1, coins, details,
    quote: order.quote, materialValue: order.materialValue, successful,
    rewardReason: successful ? '蛋糕已交付，材料费和本单收益都已入账。' : '未满足完整要求。按报价 '+order.quote+' × 得分比例的平方 × 68% 结算，最低 40 金币。' }
}

module.exports = { evaluateCake }
