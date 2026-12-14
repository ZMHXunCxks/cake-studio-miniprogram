// 订单继续从原目录抽色。新增口味只供手动配色与试摆，不改变已接订单。
const THREE = require('../libs/three.js')
const { CREAM_COLORS } = require('../../../core/catalog.js')
const colors = CREAM_COLORS.concat([
  ['matcha','抹茶绿',0x77955c], ['cocoa','可可棕',0x955d48],
  ['noir','黑巧',0x573631], ['taro','香芋紫',0xc4a5da], ['mango','芒果橙',0xffb55a]
].map(([key,name,value]) => ({key,name,value,css:'#'+value.toString(16).padStart(6,'0')})))

// 侧边花型、收边颜色、粗糙度、铭牌、挤字材料、顶面字色
const recipes = {
  white: [0,0xe8be83,.72,'berry','奶油霜','#a12f53'],
  pink: [1,0xffefd9,.67,'berry','奶油霜','#a52d50'],
  yellow: [2,0xfff7df,.62,'ivory','翻糖','#75412c'],
  blue: [1,0xfff6e9,.69,'ivory','翻糖','#274d6c'],
  matcha: [2,0xffefd6,.78,'matcha','白巧克力','#fff4d1'],
  cocoa: [0,0xeab472,.49,'cocoa','金粉巧克力','#ffdc80'],
  noir: [2,0xc28a50,.35,'cocoa','金粉巧克力','#ffce62'],
  taro: [1,0xfbe9ff,.76,'ivory','翻糖','#62376d'],
  mango: [0,0xfff2c7,.56,'ivory','奶油霜','#8f4120']
}
function recipe(key) {
  const [cut,trim,roughness,board,style,ink] = recipes[key] || recipes.white
  return {cut,trim,roughness,board,style,ink}
}
function finishCream(outer, color) {
  const {cut,trim,roughness} = recipe(color.key)
  for (const surface of [outer.side,outer.top]) {
    surface.smooth.material.roughness = roughness
    surface.ridge.material.roughness = Math.min(.9, roughness+.09)
  }
  // 两圈手工收边合并为一张网格，只在侧壁外，顶面落点和评分均不参与。
  let rim = outer.trim
  if (!rim) {
    const g = new THREE.PlaneGeometry(1,1,128,9)
    // 两道独立裱边，中间一行不连接。
    for (let i=128*4*6;i<128*5*6;i++) g.index.setX(i,0)
    rim = outer.trim = new THREE.Mesh(g,new THREE.MeshStandardMaterial({side:THREE.DoubleSide}))
    rim.name = 'cream-trim'
    outer.side.smooth.add(rim)
  }
  if (rim.userData.key === color.key) return
  rim.userData.key = color.key
  rim.material.color.setHex(trim)
  rim.material.roughness = roughness
  const g = rim.geometry, a = g.attributes.position
  for (let i=0;i<a.count;i++) {
    const angle = i%129*Math.PI/64, row = Math.floor(i/129), upper = row>=5
    const end = (row%5-2)*.5
    const wave = Math.cos(angle*(cut===1?16:24))
    const bead = cut===2 ? .65+.35*wave : 1
    const lift = upper && cut===1 ? .008*wave : 0
    const r = .1566+.0038*(1-end*end)*bead
    const y = (upper ? .056+lift : -.06) + end*(upper ? .004 : .003)*bead
    a.setXYZ(i,r*Math.sin(angle),y,r*Math.cos(angle))
  }
  a.needsUpdate=true
  g.computeVertexNormals()
  g.computeBoundingSphere()
}
// 用中文原字形做高度采样，仅保留笔画周围的三角形，输入完成后才生成。
function relief(ctx, plane, text, color, style) {
  const chocolate = style.includes('巧克力'), sugar = style === '翻糖'
  const depth = chocolate ? .00115 : sugar ? .00155 : .00235
  const grain = chocolate ? .008 : sugar ? .004 : .03
  ctx.fillStyle='#fff'
  ctx.fillText(text,256,78)
  const alpha=ctx.getImageData(0,0,512,152).data
  ctx.clearRect(0,0,512,152)
  const v=[],faces=[],stride=171
  for(let j=0;j<=50;j++) for(let i=0;i<stride;i++){
    const x=1+3*i,y=1+3*j,k=(512*y+x)*4+3
    const h=x>=511||y>=151?0:(alpha[k]*4+alpha[k-4]+alpha[k+4]+alpha[k-2048]+alpha[k+2048])/2040
    const z=depth*Math.pow(h,chocolate ? .8 : .52)*(1+grain*Math.sin(31*i+13*j))
    v.push((x-256)*.00025,(76-y)*.035/152,z-.00018)
    if(!i||!j)continue
    const a=j*stride+i,b=a-stride
    if(z || v[3*b+2]>0 || v[3*a-1]>0 || v[3*b-1]>0)faces.push(b-1,a-1,b,b,a-1,a)
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(v,3))
  g.setIndex(faces)
  g.computeVertexNormals()
  let mesh=plane.children[0]
  if(mesh){mesh.geometry.dispose();mesh.geometry=g}
  else {
    mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial())
    mesh.material.depthTest=true
    mesh.material.depthWrite=true
    mesh.name='wish-relief'
    plane.add(mesh)
  }
  const m=mesh.material
  m.color.set(color)
  m.roughness=chocolate ? .28 : sugar ? .85 : .65
  m.metalness=style==='金粉巧克力' ? .22 : 0
  m.emissive.copy(m.color).multiplyScalar(.15)
}
// 文字同时校验铭牌渐变两端。只在点选或写字时计算，不在逐帧循环中运行。
function luminance(hex) {
  const n = parseInt(hex.slice(1),16)
  return [16,8,0].reduce((sum,shift,i)=>{
    const v=((n>>shift)&255)/255
    return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
  },0)
}
function matchWish(key, counts, board) {
  const cream=colors.find(c=>c.key===key)||colors[0], base=recipe(cream.key)
  const accents=Object.keys(counts)
  const cool=['taro','blue','matcha'].includes(key)
  const berry=accents.some(x=>/berry|heart|flower|pink|bow|peach|jam/i.test(x))
  const cocoa=accents.some(x=>/chocolate|oreo|figure|cookie|cat|nailong|panda/i.test(x))
  const top=board ? ({berry:'#ae4965',matcha:'#506d3f'}[board.key]||board.css) : cream.css
  const bg=[luminance(top),luminance(board?.bottom||top)]
  const dark=bg[0] < .18
  const pale={white:'#fff8e9',pink:'#fff0f5',yellow:'#fff7db',blue:'#ecfaff',matcha:'#faffde',taro:'#faf0ff',mango:'#fff1d9'}
  const deep={taro:'#51265e',mango:'#78300d',matcha:'#16260f'}
  const accent=berry?'#842041':cocoa?'#532817':deep[key]||base.ink
  const candidates=dark ? [berry?'#ffe3ed':cocoa?'#ffe9b3':pale[key]||base.ink,cool?'#f4faff':'#fff7e7','#ffffff'] :
    [accent,base.ink,cool?'#182437':'#301614','#120b0c','#000000','#ffffff']
  const ratio=hex=>Math.min(...bg.map(v=>(Math.max(v,luminance(hex))+.05)/(Math.min(v,luminance(hex))+.05)))
  let ink=candidates.find(c=>ratio(c)>=4.5)||'#ffffff'
  // 即使装饰相同，也保留当前口味的冷暖倾向。
  if(berry||cocoa){
    const tint=dark ? pale[key]||base.ink : deep[key]||base.ink
    const tones=[1,3,5].map(i=>Math.round(parseInt(ink.slice(i,i+2),16)*.74+parseInt(tint.slice(i,i+2),16)*.26))
    const blended='#'+tones.map(n=>n.toString(16).padStart(2,'0')).join('')
    if(ratio(blended)>=4.5)ink=blended
  }
  const style=cocoa?(dark?'金粉巧克力':'巧克力'):berry?'翻糖':base.style
  return {top,ink,style,contrast:ratio(ink),outline:luminance(ink)>.4?(cool?'#202e44':'#532519'):(cool?'#eef7ff':'#fff1d8')}
}
module.exports = {colors,recipe,finishCream,relief,matchWish}

