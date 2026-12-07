// N7 工艺补全（方案 A）· 行为测试
// 覆盖：细砂糖入配方、面粉改名、旧存档兼容、油奶乳化、蛋白三次加糖、烤箱预热、震模倒扣。
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '../miniprogram/pages/kitchen')
const kitchenSource = fs.readFileSync(path.join(ROOT, 'kitchen.js'), 'utf8')
const wxml = fs.readFileSync(path.join(ROOT, 'kitchen.wxml'), 'utf8')
const ingredientSource = fs.readFileSync(path.join(ROOT, 'core/ingredient-models.js'), 'utf8')
const sceneSource = fs.readFileSync(path.join(ROOT, 'core/scene-kitchen.js'), 'utf8')

// ---- 抽出被测纯函数（kitchen.js 依赖小程序运行时，不能直接 require） ----
function extract(name) {
  const start = kitchenSource.indexOf('function ' + name + '(')
  assert.ok(start >= 0, '应能找到 ' + name)
  const bodyStart = kitchenSource.indexOf('{', start)
  let depth = 0, i = bodyStart
  for (; i < kitchenSource.length; i++) {
    if (kitchenSource[i] === '{') depth++
    else if (kitchenSource[i] === '}') { depth--; if (depth === 0) break }
  }
  return kitchenSource.slice(start, i + 1)
}
const RECIPE = eval('(' + kitchenSource.match(/const RECIPE = \[[\s\S]*?\n\]/)[0].replace('const RECIPE = ', '') + ')')
const normalizeRecipe = eval('(' + extract('normalizeRecipe') + ')')
const SUGAR_NODES = eval('(' + kitchenSource.match(/const SUGAR_NODES = \[[^\]]*\]/)[0].replace('const SUGAR_NODES = ', '') + ')')
const sugarAdditions = eval('(' + extract('sugarAdditions') + ')')
const whipStageText = eval('(' + extract('whipStageText') + ')')

test('配方含细砂糖 60g（容差 ±6g），且面粉改名为低筋面粉', () => {
  const sugar = RECIPE.find(r => r.key === 'sugar')
  assert.ok(sugar, '应新增细砂糖')
  assert.equal(sugar.target, 60)
  assert.equal(sugar.tol, 6)
  assert.equal(sugar.unit, 'g')
  const flour = RECIPE.find(r => r.key === 'flour')
  assert.equal(flour.name, '低筋面粉')
  assert.equal(flour.target, 120, '面粉目标量不变')
})

test('原有四种材料的目标量与容差未被改动', () => {
  const expected = { flour: [120, 10], milk: [60, 6], oil: [40, 4], eggs: [4, 0] }
  for (const [key, [target, tol]] of Object.entries(expected)) {
    const item = RECIPE.find(r => r.key === key)
    assert.ok(item, key + ' 应仍在配方里')
    assert.equal(item.target, target, key + ' 目标量')
    assert.equal(item.tol, tol, key + ' 容差')
  }
})

test('旧存档（4 种材料、无糖）恢复后补齐细砂糖且视为未称', () => {
  const old = [
    { key: 'flour', name: '面粉', target: 120, tol: 10, poured: 118, confirmed: true },
    { key: 'milk', name: '牛奶', target: 60, tol: 6, poured: 61, confirmed: true },
    { key: 'oil', name: '玉米油', target: 40, tol: 4, poured: 40, confirmed: true },
    { key: 'eggs', name: '鸡蛋', target: 4, tol: 0, poured: 4, confirmed: true }
  ]
  const normalized = normalizeRecipe(old)
  assert.equal(normalized.length, 5, '应补齐到 5 项')
  const sugar = normalized.find(r => r.key === 'sugar')
  assert.equal(sugar.poured, 0)
  assert.equal(sugar.confirmed, false, '缺的糖应视为未称')
  assert.equal(sugar.target, 60)
  assert.equal(normalized.find(r => r.key === 'flour').poured, 118, '已有称量值应保留')
  assert.equal(normalized.find(r => r.key === 'flour').name, '低筋面粉', '名称统一到新配方')
})

test('新存档恢复后称量值与确认状态原样保留', () => {
  const saved = RECIPE.map(r => ({ ...r, poured: r.target, confirmed: true }))
  const normalized = normalizeRecipe(saved)
  assert.equal(normalized.length, 5)
  normalized.forEach((item, i) => {
    assert.equal(item.poured, saved[i].poured)
    assert.equal(item.confirmed, true)
  })
})

test('损坏存档（recipe 非数组 / 含脏项）不会崩', () => {
  assert.equal(normalizeRecipe(undefined).length, 5)
  assert.equal(normalizeRecipe(null).length, 5)
  assert.equal(normalizeRecipe('bad').length, 5)
  const dirty = normalizeRecipe([null, { key: 'flour' }, { key: 'milk', poured: 'x', confirmed: 'yes' }])
  assert.equal(dirty.length, 5)
  assert.equal(dirty.find(r => r.key === 'flour').poured, 0, '非法称量值归零')
  assert.equal(dirty.find(r => r.key === 'milk').poured, 0)
  assert.equal(dirty.find(r => r.key === 'milk').confirmed, false)
})

test('蛋白三次加糖节点落在鱼眼泡 / 细腻 / 湿性三个阶段', () => {
  assert.equal(sugarAdditions(0), 0)
  assert.equal(sugarAdditions(24), 0)
  assert.equal(sugarAdditions(25), 1, '鱼眼泡时加第一次')
  assert.equal(sugarAdditions(54), 1)
  assert.equal(sugarAdditions(55), 2, '细腻时加第二次')
  assert.equal(sugarAdditions(79), 2)
  assert.equal(sugarAdditions(80), 3, '湿性时加第三次')
  assert.equal(sugarAdditions(100), 3)
  // 与 whipStageText 的阶段边界对应
  assert.equal(whipStageText(24), '鱼眼大泡')
  assert.equal(whipStageText(25), '细腻泡沫')
  assert.equal(whipStageText(55), '湿性发泡（提起有弯钩）')
  assert.equal(whipStageText(80), '硬性发泡（直立尖角，可以拌了）')
})

test('油奶乳化阈值低于蛋黄糊成形点，且不新增 phase', () => {
  assert.match(kitchenSource, /const EMULSIFY_UNTIL = 34/)
  // R4：硬切换已改为连续过渡，断言随之更新为「过渡以 EMULSIFY_UNTIL 为中心」，
  // 仍然锁住「乳化阈值低于成形点」这个工艺行为，而不是锁某一种实现写法。
  assert.match(kitchenSource, /blendYolkBatter\(p\)/, '应由连续过渡驱动蛋黄糊成形')
  assert.match(kitchenSource, /EMULSIFY_UNTIL - SPAN \/ 2/, '过渡区间应以乳化阈值为中心')
  assert.match(kitchenSource, /batter\.visible = ease > 0/, '蛋黄糊应随进度淡入')
  // 方案 A：不新增 phase
  const valid = kitchenSource.match(/const VALID_PHASES = \[([\s\S]*?)\]/)
  assert.ok(valid, '应能找到 VALID_PHASES')
  assert.doesNotMatch(valid[1], /sift|emulsify|creamWhip|cool/, '不应新增 phase')
})

test('细砂糖在两个碗里都有模型，且摆放不与原有材料重叠', () => {
  assert.match(ingredientSource, /items\.sugar = sugar/, '应有糖罐模型')
  assert.match(sceneSource, /addContent\('sugar', sugar\)/, '两个碗都应有糖')
  const spots = [...sceneSource.matchAll(/ingredients\.items\.(\w+)\.position\.set\(([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\)/g)]
    .map(m => ({ key: m[1], x: +m[2] }))
  assert.equal(spots.length, 5, '应摆放 5 种原料')
  const xs = spots.map(s => s.x).sort((a, b) => a - b)
  for (let i = 1; i < xs.length; i++) {
    assert.ok(xs[i] - xs[i - 1] >= .4, `相邻原料间距应 ≥0.4m，实际 ${(xs[i] - xs[i - 1]).toFixed(2)}`)
  }
  assert.ok(spots.some(s => s.key === 'sugar'), '糖罐应摆在货架上')
})

test('分蛋完成后把糖分到蛋白碗', () => {
  // R4：在 splitSugar 后追加了过渡重置，断言放宽为「done 时调用 splitSugar」。
  assert.match(kitchenSource, /if \(done\) \{[\s\S]{0,120}this\.splitSugar\(\)/)
  assert.match(kitchenSource, /splitSugar\(\)\s*\{[\s\S]*?this\.bowlB\.contents\.sugar/)
})

test('烤箱预热先于烘烤，且预热期间不重复触发', () => {
  // 任务三：预热结束后先播「开门 → 模具飞入 → 关门」，门关完才启动烘烤计时。
  assert.match(kitchenSource, /this\.data\.phase !== 'bake' \|\| this\.preheatTimer \|\| this\._ovenAnim\) return/, '预热或门动画期间应挡住重复点击')
  assert.match(kitchenSource, /this\.preheatTimer = setTimeout\([\s\S]*?this\.playOvenIn\(\)/, '预热结束先送模具入炉')
  assert.match(kitchenSource, /finishOvenAnim\(\)\s*\{[\s\S]*?this\.startBaking\(\)/, '门关完才开烤')
  assert.match(wxml, /preheating \? '预热中…' : '开始烤胚'/)
})

test('出炉后先震模倒扣，播完才进装花嘴', () => {
  // 任务三：出炉先开门把模具取回转盘，再接震模倒扣冷却。
  assert.match(kitchenSource, /finishBake\(\)\s*\{[\s\S]*?this\.playOvenOut\(\)/, 'finishBake 应先开门取模具')
  assert.doesNotMatch(kitchenSource.match(/finishBake\(\)\s*\{[\s\S]*?\n  \},/)[0], /phase: 'nozzlePlace'/, 'finishBake 不应直接进装花嘴')
  assert.match(kitchenSource, /finishOvenAnim\(\)\s*\{[\s\S]*?this\.playCoolDown\(\)/, '模具回位后才转去冷却表现')
  const cool = kitchenSource.match(/playCoolDown\(\)\s*\{[\s\S]*?\n  \},/)[0]
  assert.match(cool, /phase: 'nozzlePlace'/, '冷却结束才进装花嘴')
  // R7：翻转角改为由 angle 变量驱动（原先是 Math.PI * ease 的内联写法）
  assert.match(cool, /rotation\.z = angle/, '应有倒扣翻转')
  assert.match(cool, /this\.cake\.position\.y = homeY \+ Math\.abs\(Math\.sin/, '应有震模抖动')
})

test('倒扣连着模具做，抬高量按角度解析计算不穿模，冷却结束才脱模', () => {
  const bake = kitchenSource.match(/finishBake\(\)\s*\{[\s\S]*?\n  \},/)[0]
  assert.match(bake, /this\.pan\.visible = true/, '出炉时模具应保留，冷却结束才脱模')
  const cool = kitchenSource.match(/playCoolDown\(\)\s*\{[\s\S]*?\n  \},/)[0]
  assert.match(cool, /setFromObject\(this\.pan\)/, '应按模具实际尺寸量取半径与高度')
  // R7：原先抬高量只取模具高度（≈0.145），但翻到 90°~133° 时圆筒侧壁半径（0.157）
  // 会扫到台面，实际需 0.2137，差额 6.9cm 造成穿模。改为按当前角度解析计算最低点。
  assert.match(cool, /liftFor\(angle\)/, '抬高量应按当前角度解析计算')
  assert.match(cool, /panRadius/, '应量取模具半径参与计算')
  assert.doesNotMatch(cool, /homeY \+ lift \* ease/, '不应再用固定抬高量')
  assert.match(cool, /this\.pan\.visible = false/, '冷却结束应脱模')
  assert.doesNotMatch(cool, /\+ \.16 \* ease/, '不应再用写死的抬高量')
  // 模具本身是无底圆筒，倒扣必须补一个模具底才看得出翻面
  assert.match(cool, /panBottom\.visible = true/, '翻面时应显示模具底')
  assert.match(cool, /panBottom\.visible = false/, '脱模时应隐藏模具底')
  const scene = fs.readFileSync(path.join(__dirname, '../miniprogram/pages/kitchen/core/scene-kitchen.js'), 'utf8')
  assert.match(scene, /panBottom\.visible = false/, '模具底默认应隐藏')
  assert.match(scene, /cake\.add\(pan\)[\s\S]*?pan\.add\(panBottom\)/, '模具底应挂在模具上')
  assert.match(kitchenSource, /this\.panBottom = ctx\.panBottom/, '页面应拿到模具底')
})

test('冷却动画结束后蛋糕姿态归位', () => {
  const cool = kitchenSource.match(/playCoolDown\(\)\s*\{[\s\S]*?\n  \},/)[0]
  assert.match(cool, /this\.cake\.rotation\.z = 0/, '结束时应翻回正位')
  assert.match(cool, /this\.cake\.position\.y = homeY/, '结束时应回到原高度')
})

test('重做本单会归位蛋糕姿态并清掉新定时器', () => {
  assert.match(kitchenSource, /onRestart\(\)\s*\{[\s\S]*?this\.cake\.rotation\.z = 0/)
  // N13 把三处重复的定时器清理抽成了 clearBakeTimers()
  const helper = kitchenSource.match(/clearBakeTimers\(\)\s*\{[\s\S]*?\n  \},/)[0]
  assert.match(helper, /clearInterval\(this\.bakeTimer\)/, '应清烘烤定时器')
  assert.match(helper, /clearTimeout\(this\.preheatTimer\)/, '应清预热定时器')
  assert.match(helper, /clearTimeout\(this\.coolTimer\)/, '应清冷却定时器')
  assert.match(helper, /panBottom\.visible = false/, '应隐藏模具底')
  const calls = kitchenSource.match(/this\.clearBakeTimers\(\)/g) || []
  assert.ok(calls.length >= 3, '三处清理点都应改调 clearBakeTimers，实际 ' + calls.length)
})

test('不新增 phase、不改存档键、不改评分权重', () => {
  const scoring = fs.readFileSync(path.join(__dirname, '../miniprogram/core/scoring.js'), 'utf8')
  assert.match(scoring, /add\('recipe', '称量配比', 20/, '称量配比仍是 20 分')
  assert.doesNotMatch(kitchenSource, /cake_studio_checkpoint[^\n]*sugar/, '不应把糖写进存档键')
  // recipe 仍是数组结构，只是多一项
  assert.match(kitchenSource, /cp\.recipe !== undefined && !Array\.isArray\(cp\.recipe\)/)
})
