// 故事单与轮换主题共用配方表；只使用本机练习断点，不结算金币。
const {normalizeOrder,createOrder}=require('./orders.js')
const {getItem,BASE_FRUITS}=require('./catalog.js')
const recipes={
 welcome:['草莓见面礼','天天开心',2,'pink',[]],
 tea:['抹茶椰香回礼','谢谢你',3,'matcha',['matcha','coconut']],
 berry:['芝士莓果回礼','谢谢你',3,'pink',['cheese','blueberry']],
 honey:['芒果下午茶','一起喝茶',4,'mango',['mango']],
 cocoa:['可可下午茶','一起喝茶',4,'cocoa',['chocolate']],
 snow:['椰香雪花','冬日快乐',3,'white',['coconut']],
 peach:['蜜桃花环','岁岁平安',4,'pink',['peach']]
}
const letters=[
 ['相遇','新邻居搬来了，想给他送一份甜点。',['welcome']],
 ['回礼','邻居寄来一封感谢信。给他选个新口味吧。',['tea','berry']],
 ['下午茶','两位朋友都来了，挤四朵花，一起喝下午茶吧。',['honey','cocoa']]
]
const themes=[
 ['欢迎新邻居','挑一种水果，给新邻居送一块见面礼。',['welcome','peach']],
 ['清新或酸甜','今天的回礼选抹茶还是莓果？',['tea','berry']],
 ['下午茶合照','点缀一份下午茶，再去作品册给它挑相框。',['honey','cocoa']],
 ['橱窗回顾日','再做一回旧作，换个花型。完成后可切换作品对照。',['snow','peach']]
]
function agenda(history=[],date=new Date()){
 const day=Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())
 const week=((Math.floor((day-Date.UTC(2026,11,14))/604800000)%4)+4)%4
 const stage=Math.min(3,history.length)
 const letter=letters[stage%3],theme=themes[week]
 return {stage,week,letter,theme}
}
function prepare(id,chapter){
 const key=recipes[id]?id:'welcome'
 const [title,wish,rosettes,colour,keys]=recipes[key]
 const base=createOrder({coins:0},()=>0)
 const fillings=keys.map(key=>({key,name:(getItem(key)||BASE_FRUITS.find(i=>i.key===key)).name,count:1}))
 const order=normalizeOrder({...base,title,wish,rosettes,fillings,story:key,chapter,colour})
 return {order,creamLayers:{fill1:colour,fill2:'white',coat:colour},
   fruitLayers:[0,1].map(()=>Object.fromEntries(keys.map(k=>[k,1])))}
}
module.exports={agenda,prepare,recipes,letters,themes}
