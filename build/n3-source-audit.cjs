const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..')
const definitions = [
  ['miniprogram/pages/kitchen/core/scene-kitchen.js', /const fruits =|fruits\.position|slice\.add\(fruits\)|return \{ ridge, smooth, fruits, seam \}/, '创建时fruits挂到下层slice；继承父节点显隐与变换'],
  ['miniprogram/pages/kitchen/assembly.js', /const group = this\.fillings\[index\]\.fruits|group\.add\(fruit\)|contactShadow.*visible|a\.group\.remove\(mesh\)|disposeScene\(mesh\)|fruits|fitLayer\(|this\.cake\.attach\(slice\)|this\.beginPipeStage\(next\)/, '放置/落下/主动清除/盖层路径；contactShadow只影响阴影，不是整个材料'],
  ['miniprogram/pages/kitchen/kitchen.js', /fruitLayers|disposeScene\(f\.fruits\)|f\.fruits\.clear|slices\.forEach|slice\.visible =|s\.position\.set|disposeScene\(this\.scene|this\.dispose\(\)/, '恢复/重做/整场景释放入口；和正常盖层分开统计']
]
const result = { generatedAt: new Date().toISOString(), scope: 'N3果料生命周期：直接增删、显隐、释放及父节点/断点路径',
  initialHypothesis: '盖层可能隐藏或清空对象；未据静态代码认定发生。', operations: [] }
for (const [file, pattern, condition] of definitions) {
  const lines = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/)
  lines.forEach((code, index) => {
    if (pattern.test(code)) result.operations.push({ file, line: index + 1, code: code.trim(), condition })
  })
}
result.paths = [
  { name: '正常盖层', entry: 'onNextLayer → fitLayer → cake.attach(upperSlice) → advancePhase → beginPipeStage(next) → advanceLayers', clearFruitOperation: '未找到直接清空/释放fruits的操作，须用30轮前后UUID与数量实测确认' },
  { name: '主动取走材料', entry: 'onClearFruit → rework(kind=fruit) → advanceIngredients', trigger: '用户主动清空/取走错料，随后remove+dispose' },
  { name: '重做', entry: 'onRestart', trigger: '明确重做；释放并清空全部fruits属于预期行为' },
  { name: '退出', entry: 'onHide/saveCheckpoint；onUnload/saveCheckpoint/dispose', trigger: '退出前保存计数，卸载释放场景；需要恢复时重建已完成夹心网格' },
  { name: '恢复', entry: 'restoreCheckpoint → solidFilling', trigger: 'fill2/coat/pipe/deco/write中已完成的夹心；读取fruitLayers的代码位置已列出，实际重建与否需运行记录证明' }
]
fs.writeFileSync(path.join(__dirname, 'n3-fruit-lifecycle.json'), JSON.stringify(result, null, 2))
console.log(JSON.stringify({ operations: result.operations.length, paths: result.paths.length, file: 'build/n3-fruit-lifecycle.json' }))
