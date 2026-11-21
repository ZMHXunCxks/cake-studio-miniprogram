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
  const errors = (input.recipe || []).map(item => ({ name: item.name,
    error: Math.max(0, Math.abs(item.poured - item.target) - (item.tol || 0)) / Math.max(1, item.target) }))
  const excess = errors.reduce((sum, item) => sum + item.error, 0) / Math.max(1, errors.length)
  add('recipe', '称量配比', 20, excess * 45, errors.filter(item => item.error > 0).map(item => item.name + '超出合理称量范围').join('；'))
  const defoam = Math.max(0, input.defoam || 0)
  add('craft', '搅拌与蓬松度', 20, (defoam - 15) * .38, '翻拌消泡 ' + Math.round(defoam) + '%，动作慢一点可保留更多空气')
  add('coat', '奶油抹面', 15, Math.max(0, 85 - (input.coverage == null ? 0 : input.coverage)) * .3, '抹面覆盖 ' + Math.round(input.coverage || 0) + '%，还有部分没有抹匀')
  const fillingReasons = []
  let fillingLoss = 0
  for (let layer = 0; layer < 2; layer++) {
    const actual = input.fruitLayers?.[layer] || {}
    for (const item of order.fillings) {
      const missing = Math.max(0, item.count - (actual[item.key] || 0))
      if (missing) { fillingLoss += 5 * missing / item.count; fillingReasons.push('第' + (layer + 1) + '层' + item.name + '少了' + missing + '份') }
    }
    const extra = Object.keys(actual).filter(key => actual[key] > 0 && !order.fillings.some(item => item.key === key))
    if (extra.length) { fillingLoss += 5; fillingReasons.push('第' + (layer + 1) + '层多放了' + extra.map(nameOf).join('、')) }
  }
  add('filling', '夹心要求', 15, fillingLoss, fillingReasons.join('；'))
  const wrongCream = ['fill1', 'fill2', 'coat'].filter(key => input.creamLayers?.[key] !== order.cream)
  add('cream', '奶油口味与颜色', 10, wrongCream.length * 3.34, '有' + wrongCream.length + '层奶油与' + order.creamName + '不一致')
  let decoLoss = 0
  const decoReasons = [], actual = input.decorationCounts || {}
  for (const item of order.decorations) {
    const missing = Math.max(0, item.count - (actual[item.key] || 0))
    if (missing) { decoLoss += 5; decoReasons.push(item.name + '少了' + missing + '件') }
    if ((actual[item.key] || 0) > item.count) { decoLoss += 2; decoReasons.push(item.name + '超出客人要求数量') }
  }
  if (order.version === 2) {
    const extra = Object.keys(actual).filter(key => actual[key] > 0 && !order.decorations.some(item => item.key === key))
    if (extra.length) { decoLoss += 4; decoReasons.push('客人未要求' + extra.map(nameOf).join('、')) }
  }
  if ((input.rosettes || 0) < order.rosettes) { decoLoss += 3; decoReasons.push('奶油花少于' + order.rosettes + '朵') }
  add('decoration', '顶面装饰', 10, decoLoss, decoReasons.join('；'))
  add('wish', '祝福文字', 10, (input.wish || '').includes(order.wish) ? 0 : 10, '未写上客人要求的「' + order.wish + '」')
  const score = details.reduce((sum, row) => sum + row.earned, 0)
  const correct = details.filter(row => ['filling', 'cream', 'decoration', 'wish'].includes(row.key)).every(row => !row.deduction)
  const successful = correct && score >= 75
  const coins = successful
    ? Math.max(order.materialValue + 80, Math.round(order.quote * (.65 + .35 * score / 100)))
    : Math.max(40, Math.round(order.quote * Math.pow(score / 100, 2) * .68))
  return { score, stars: score >= 80 ? 3 : score >= 60 ? 2 : 1, coins, details,
    quote: order.quote, materialValue: order.materialValue, successful,
    rewardReason: successful ? '符合客人要求，报酬覆盖本单材料补货及顶饰购买价，并包含制作收益。' : '本单存在漏放、错放或制作不足，按完成质量结算。查看下方说明可改进下一单。' }
}

module.exports = { evaluateCake }
