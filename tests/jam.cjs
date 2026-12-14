// 覆盖单点、折返、跨笔叠涂和撤销。坐标为蛋糕局部米制坐标。
const assert=require('node:assert/strict')
const core='../game/pages/kitchen/core/'
const T=require('../game/pages/kitchen/libs/three.js')
const jam=require(core+'jam-puddle.js')
const {createFruitModel}=require(core+'fruit-models.js')
const {disposeScene}=require(core+'dispose-scene.js')
for(const layer of [true,false]){
  const parent=new T.Group()
  function add(x){
    const root=createFruitModel('jam',null,layer)
    root.position.set(x,-.0012,0)
    jam.attach(parent,root)
    return root.children[0]
  }
  const a=add(0),p=new T.Vector3()
  const initial=jam.thickness(a,p)
  assert(initial>.002&&initial<.007)
  const stamp=z=>{a.userData.path.push(new T.Vector3(0,0,z));jam.spread(a)}
  stamp(.042);stamp(.085);stamp(.033);stamp(0)
  const second=jam.thickness(a,p)
  assert(second>initial)
  const b=add(.004)
  assert(jam.thickness(b,p)>initial)
  assert.equal(parent.children.length,2)
  parent.remove(b.parent);disposeScene(b)
  assert.equal(jam.thickness(a,p),second)
  const times=[]
  for(let i=1;i<=94;i++){
    const t=performance.now()
    a.userData.path.push(new T.Vector3(.098*Math.sin(i*.13),0,.097*Math.sin(i*.23)))
    jam.spread(a)
    times.push(performance.now()-t)
  }
  const {attributes:attrs,drawRange,index}=a.geometry
  assert(attrs.color.itemSize===4&&drawRange.count>0)
  for(let j=0;j<drawRange.count;j++)assert(index.array[j]<attrs.position.count)
  for(const attr of Object.values(attrs))assert(attr.array.every(Number.isFinite))
  assert(jam.thickness(a,p)<=.0082)
  console.log({layer,initial,second,points:a.userData.path.length,p95:times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1].toFixed(2)})
}
