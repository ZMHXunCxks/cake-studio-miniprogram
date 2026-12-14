// 服务端只接收玩家操作，价格、订单、评分和奖励均由服务端决定。
const {createOrder,menu}=require('./core/orders')
const {getItem,BASE_FRUITS,CREAM_COLORS}=require('./core/catalog')
const {evaluateCake}=require('./core/scoring')
const store=require('./core/storage')
const {RECIPE,VALID_PHASES}=require('./core/recipe')
// 订单抽色仅 4 种，手动配色和自动外层还会使用厨房的 5 种扩展色。
const creamKeys=new Set([...CREAM_COLORS.map(c=>c.key),'matcha','cocoa','noir','taro','mango'])
const check=value=>{if(!value)throw Error('无效的游戏操作')}
function amounts(data,save,decoration=false){
  check(data&&typeof data==='object'&&!Array.isArray(data))
  for(const [key,n] of Object.entries(data)){
    const item=getItem(key)
    check(Number.isSafeInteger(n)&&n>0&&n<=500)
    check(BASE_FRUITS.some(x=>x.key===key)||item?.cat==='filling'&&save.inventory[key]>0||
      decoration&&(key==='candle'||(item?.cat==='deco'&&save.owned.includes(key))))
  }
  return data
}
function normalize(input,save){
  const value=(n,max)=>{check(Number.isFinite(n)&&n>=0&&n<=max);return n}
  const recipe=RECIPE.map((base,i)=>{
    const row=input.recipe?.[i]
    check(row?.key===base.key)
    return {...base,poured:value(row.poured,base.target*2),confirmed:row.confirmed===true}
  })
  const creamLayers={}
  for(const key of ['fill1','fill2','coat']){
    const color=input.creamLayers?.[key]
    if(color){check(creamKeys.has(color));creamLayers[key]=color}
  }
  const fruitLayers=[0,1].map(i=>amounts(input.fruitLayers?.[i]||{},save))
  return {recipe,creamLayers,fruitLayers}
}
function initial(){return {save:store.load(),checkpoint:null,order:null}}
function apply(current,a){
  const {save,order}=current
  const key=a.key
  switch(a.kind){
    case 'begin':{
      check(!order)
      return {...current,order:a.choice===0||a.choice===1?menu(save)[a.choice]:createOrder(save)}
    }
    case 'buy':{
      const result=store.purchase(save,key)
      check(result.save)
      return {...current,save:result.save}
    }
    case 'toggle':{
      const next=store.toggleEnvironment(save,key)
      check(next)
      return {...current,save:next}
    }
    case 'move':{
      check(Number.isFinite(a.x)&&Number.isFinite(a.y)&&['left','right','back','front'].includes(a.wallId))
      const next=store.setArtPosition(save,key,a.x,a.y,a.wallId)
      check(next.save)
      return {...current,save:next.save}
    }
    case 'checkpoint':{
      check(order&&VALID_PHASES.includes(a.phase)&&a.phase!=='result')
      const checkpoint={...normalize(a,save),phase:a.phase,order,completedAtStart:save.completedOrders}
      if(a.currentKey!=null){
        check(RECIPE.some(row=>row.key===a.currentKey))
        checkpoint.currentKey=a.currentKey
      }
      for(const [k,max] of Object.entries({eggsLeft:4,sliceCount:2,turnSpeed:100,coatCoverage:100,stirRatio:1,defoam:40})){
        if(a[k]!=null){check(Number.isFinite(a[k])&&a[k]>=0&&a[k]<=max);checkpoint[k]=a[k]}
      }
      if(a.art&&['pipe','deco','write'].includes(a.phase)){
        const {items,mode,board,ink,wish}=a.art
        check(Array.isArray(items)&&items.length<=500)
        const short=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{0,28}$/.test(s)?s:''
        checkpoint.art={mode:mode==='plaque'?'plaque':'cake',board:short(board),ink:short(ink),wish:wish===true,
          items:items.map(({type,p,q,s,r})=>{
            check(type==='rosette'||BASE_FRUITS.some(i=>i.key===type)||order.decorations.some(i=>i.key===type))
            check(Number.isFinite(r)&&r>=0&&r<1)
            for(const [v,len,limit] of [[p,3,1],[q,4,1.01],[s,3,10]])check(Array.isArray(v)&&v.length===len&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=limit))
            return {type,p,q,s,r}
          })}
      }
      return {...current,checkpoint}
    }
    case 'restart':return {...current,checkpoint:null}
    case 'finish':{
      check(order&&current.checkpoint?.phase==='write')
      const input=normalize(current.checkpoint,save)
      check(input.recipe.every(row=>row.confirmed))
      check(Number.isFinite(a.defoam)&&a.defoam>=0&&a.defoam<=100)
      check(Number.isInteger(a.rosettes)&&a.rosettes>=0&&a.rosettes<=500)
      check(typeof a.wish==='string'&&Array.from(a.wish).length<=8)
      const decorationCounts=amounts(a.decorationCounts,save,true)
      const result=evaluateCake({...input,order,decorationCounts,rosettes:a.rosettes,wish:a.wish,defoam:a.defoam,coverage:current.checkpoint.coatCoverage})
      const consumed=store.consumeFillings(save,input.fruitLayers,decorationCounts)
      check(consumed.save)
      const next=consumed.save
      next.coins+=result.coins
      next.completedOrders++
      next.totalCakes++
      next.ratingCount++
      next.totalScore+=result.score
      next.bestScore=Math.max(next.bestScore,result.score)
      next.exp+=result.score
      while(next.exp>=next.level*100){next.exp-=next.level*100;next.level++}
      if(next.level>=2&&!next.unlocked.includes('candle'))next.unlocked=next.unlocked.concat('candle')
      return {save:{...store.withStarterReward(next).save,starterRewardNotice:false},order:null,checkpoint:null}
    }
    default:throw Error('不接受直接写入余额或整份存档')
  }
}
module.exports={initial,apply,creamKeys}

