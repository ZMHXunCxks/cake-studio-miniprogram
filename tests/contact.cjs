const assert=require('node:assert/strict'),fs=require('node:fs')
global.wx={createCanvas:()=>({})}
const T=require('../game/pages/kitchen/libs/three.js')
const {createFruitModel}=require('../game/pages/kitchen/core/fruit-models.js')
const {createDecorationModel}=require('../game/pages/kitchen/core/cake-decor.js')
const contact=require('../game/pages/kitchen/core/topping-contact.js')
const fsx=require('../game/pages/kitchen/finishing.js')
const flavors=['strawberry','mango','blueberry']
const pose=n=>[n.position.x,n.position.y,n.position.z,n.scale.x,n.scale.y,n.scale.z,n.geometry?.uuid,n.userData.contactShadow?.visible]
function make(type,x=0,z=0){
 const n=flavors.includes(type)?createFruitModel(type):createDecorationModel(type)
 if(type==='strawberry')n.children[0].position.y-=.00496
 n.userData.isDecoration=true
 n.userData.type=type
 n.position.set(x,.153,z)
 return n
}
let pairs=0,presses=0,restores=0,peak=0
const evidence=[]
function drop(g,b){
 const t=performance.now()
 assert(contact.place(g,b))
 contact.advance(g,Infinity)
 peak=Math.max(peak,performance.now()-t)
 assert(b.position.y>=.153&&Number.isFinite(b.position.y))
}
function check(g,base,upper,dist){
 const curr=pose(base)
 drop(g,upper);pairs++
 const delta=upper.position.y-.153
 if(base.scale.y<curr[4])presses++
 assert.equal(delta,0)
 assert(Math.hypot(base.position.x-upper.position.x,base.position.z-upper.position.z)>=contact.radius(base)+contact.radius(upper)-1e-6)
 if(dist>.06)assert.deepEqual(pose(base),curr)
 const lower=pose(base),second=pose(upper)
 const third=make('blueberry',dist)
 drop(g,third)
 assert.equal(third.position.y,.153)
 assert(third.position.distanceTo(upper.position)>=contact.radius(third)+contact.radius(upper)-1e-6)
 contact.restore(third);g.remove(third)
 assert.deepEqual(pose(base),lower)
 assert.deepEqual(pose(upper),second)
 contact.restore(upper);g.remove(upper)
 assert.deepEqual(pose(base),curr)
 restores+=2
 if(!dist)evidence.push([base.userData.type,upper.userData.type,+delta.toFixed(6)])
}
for(const angle of [0,1.22,-2.8]){
 for(const a of flavors)for(const b of flavors)for(const d of [0,.008,.018,.08]){
   const g=new T.Group();g.position.set(.3,.91,-.23);g.rotation.y=angle
   const base=make(a)
   g.add(base)
   check(g,base,make(b,d),d)
 }
}
const sticks=['bear','flower','macaron']
for(const k of sticks){
 const group=new T.Group(),base=make(k),current=pose(base)
 group.add(base)
 drop(group,make('blueberry'))
 assert.deepEqual(pose(base),current)
}
assert.equal(fsx.spotBlockReason.call({data:{phase:'deco'},spotRadius:()=>.018,wishBearing:0},new T.Vector3(.16,0,0)),'OUT')
for(const kind of ['blueberry','cream']){
 const g=new T.Group()
 const nodes=[]
 for(let i=0;i<7;i++){
   const b=make('blueberry')
   if(!i&&kind==='cream'){b.userData.isRosette=true;b.userData.flowerScale=1}
   drop(g,b);nodes.push(b)
   assert.equal(b.position.y,.153)
 }
 const before=nodes.map(pose),top=make('blueberry')
 drop(g,top)
 assert(top.position.y>.16,'整圈铺满才叠层')
 assert(nodes.some(n=>n.scale.y<1))
 assert(nodes[0].scale.y<1)
 presses++
 contact.restore(top);g.remove(top)
 assert.deepEqual(nodes.map(pose),before)
}
const edge=new T.Group()
drop(edge,make('blueberry',.14))
const roll=make('blueberry',.14)
assert(contact.place(edge,roll))
const positions=new Set(),start=Date.now()
for(let i=0;i<=650;i+=16){
 contact.advance(edge,start+i)
 positions.add(roll.position.toArray().filter((_,i)=>i!==1).map(n=>n.toFixed(6)).join(','))
 assert(Math.hypot(roll.position.x,roll.position.z)+contact.radius(roll)<.157001)
}
assert(positions.size>10)
console.log({pairs,presses,restores,peak,positions:positions.size})
fs.writeFileSync('build/stack.json',JSON.stringify({pairs,presses,restores,peak,evidence},null,2))
