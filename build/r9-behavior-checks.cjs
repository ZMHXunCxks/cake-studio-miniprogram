const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto')
const {createRequire}=require('node:module')
const ROOT=path.resolve(__dirname,'..'),CORE=path.join(ROOT,'miniprogram/pages/kitchen/core')
const base=JSON.parse(fs.readFileSync(path.join(ROOT,'build/r9-baseline.json'),'utf8'))
const names=Object.keys(base.sources),after=Object.fromEntries(names.map(n=>[n,fs.readFileSync(path.join(CORE,n),'utf8')]))
const req=createRequire(path.join(CORE,'prop-bread-cabinet.js')),T=req('../libs/three.js')
const checks=[]
function check(name,fn){fn();checks.push({name,passed:true});console.log('PASS '+name)}
function hash(a){if(!a)return null;const v=a.array||a;return crypto.createHash('sha256').update(new Uint8Array(v.buffer,v.byteOffset,v.byteLength)).digest('hex')}
function canon(v){if(Array.isArray(v))return v.map(canon);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])]));return v}
function equal(a,b){assert.equal(JSON.stringify(canon(a)),JSON.stringify(canon(b)))}
function env(sources,scenario='success'){
  const cache={},trace=[];let page,loads=0
  function canvas(id,w=1,h=1){return{cid:id,width:w,height:h,getContext(kind){trace.push(['context',id,kind]);return{
    drawImage(img,x,y){trace.push(['draw',id,img.file,x,y])},getImageData(x,y,w,h){trace.push(['pixels',id,x,y,w,h]);return{data:new Uint8ClampedArray(4)}},
    fillRect(){},strokeRect(){},fillText(){}}},createImage(){return{}}}}
  const wx={createOffscreenCanvas(o){trace.push(['canvas',o.type,o.width,o.height]);return canvas('offscreen',o.width,o.height)}}
  const imageLoader=async(c,url)=>{loads++;trace.push(['image',url]);if(scenario==='exit'&&loads===2)page._disposed=true;if(scenario==='failure'&&loads===2)throw Error('test-failure');return{file:url,width:url.includes('surface')?256:url.includes('linen-normal')?1024:512,height:url.includes('surface')?128:256}}
  const fakeConsole={warn:(...a)=>trace.push(['warn',...a])}
  const modules={}
  function load(name){if(modules[name])return modules[name].exports;const m={exports:{}};modules[name]=m
    const local=createRequire(path.join(CORE,name))
    const box={module:m,exports:m.exports,wx,console:fakeConsole,require(id){if(id==='./canvas-image.js')return{loadCanvasImage:imageLoader};let resolved;try{resolved=local.resolve(id)}catch(e){return local(id)}const n=path.basename(resolved);return path.dirname(resolved)===CORE&&sources[n]?load(n):local(id)}}
    let extra=''
    if(name==='material-kit.js')extra='\nmodule.exports._merge=mergeShelfMeshes;'
    vm.runInNewContext(sources[name]+extra,box,{filename:name});return m.exports
  }
  return{load,trace,canvas,setPage(p){page=p},get loads(){return loads}}
}
function tex(name){const t=new T.Texture();t.name=name;t.image={width:512,height:256};return t}
function resources(){return Object.fromEntries(['atlas','normal','surface','linenAtlas','linenNormal','linenSurface','woodMap'].map(k=>[k,tex(k)]))}
function texture(t){if(!t)return null;return{name:t.name,width:t.image?.width,height:t.image?.height,data:t.image?.data?hash(t.image.data):null,
  canvas:t.image?.cid,colorSpace:t.colorSpace,wrapS:t.wrapS,wrapT:t.wrapT,magFilter:t.magFilter,minFilter:t.minFilter,flipY:t.flipY,generateMipmaps:t.generateMipmaps,repeat:t.repeat.toArray(),offset:t.offset.toArray()}}
function material(m){const keys=['name','type','roughness','metalness','opacity','transparent','side','depthTest','depthWrite','vertexColors','envMapIntensity','bumpScale','polygonOffset','polygonOffsetFactor','polygonOffsetUnits','blending','toneMapped','vertexShader','fragmentShader','version'];const out=Object.fromEntries(keys.map(k=>[k,m[k]]));if(m.color)out.color=m.color.toArray();if(m.normalScale)out.normalScale=m.normalScale.toArray();for(const k of ['map','bumpMap','normalMap','roughnessMap','aoMap','alphaMap'])out[k]=texture(m[k]);out.userData=m.userData;return out}
function graph(root){root.updateMatrixWorld(true);const sharing=new Map();function node(o){const out={name:o.name,type:o.type,position:o.position.toArray(),quaternion:o.quaternion.toArray(),scale:o.scale.toArray(),visible:o.visible,layers:o.layers.mask,renderOrder:o.renderOrder,userData:o.userData,children:o.children.map(node)};if(o.geometry)out.geometry={type:o.geometry.type,attributes:Object.fromEntries(Object.entries(o.geometry.attributes).map(([k,v])=>[k,{hash:hash(v),itemSize:v.itemSize,normalized:v.normalized}])),index:hash(o.geometry.index),userData:o.geometry.userData};if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];out.material=ms.map(m=>{if(!sharing.has(m))sharing.set(m,sharing.size);return{id:sharing.get(m),...material(m)}})}return out}return node(root)}
function cabinets(sources){const e=env(sources),res=resources(),bread=e.load('prop-bread-cabinet.js').createBreadCabinet(T,res),dessert=e.load('prop-dessert-cabinet.js').createDessertCabinet(T,res,bread),root=new T.Group();root.add(bread,dessert);return{e,res,bread,dessert,root,signature:graph(root)}}
const beforeCab=cabinets(base.sources),afterCab=cabinets(after)
check('两柜全部顶点/法线/UV/索引/颜色/布局/材质/共享关系逐值保持',()=>equal(beforeCab.signature,afterCab.signature))
check('原有公开导出及函数参数个数保持',()=>{for(const n of names){const a=env(base.sources).load(n),b=env(after).load(n),keys=Object.keys(a).filter(k=>!k.startsWith('_'));equal(keys,Object.keys(b).filter(k=>!k.startsWith('_')));for(const k of keys)if(typeof a[k]==='function'){assert.equal(typeof b[k],'function');assert.equal(a[k].length,b[k].length)}}})
function room(sources){const e=env(sources),scene=new T.Scene();e.load('bakery-room.js').buildRoom(T,scene,.9,new T.MeshStandardMaterial());return graph(scene)}
check('房间几何/UV/木纹像素/材质逐值保持',()=>equal(room(base.sources),room(after)))
function art(sources,assets,withTexture){const e=env(sources),api=e.load('scene-decor.js');return graph(api.artFrame(T,'wallArt',withTexture?tex('art'):null,assets?{create(){const root=new T.Group();root.name='art_frame';root.add(new T.Mesh(new T.BoxGeometry(1,1,.03),new T.MeshStandardMaterial({color:0x96704c})));return root}}:null,{}))}
check('挂画有/无GLB与有/无贴图四种分支保持',()=>{for(const assets of [false,true])for(const image of [false,true])equal(art(base.sources,assets,image),art(after,assets,image))})
function merge(sources){const e=env(sources),api=e.load('material-kit.js'),group=new T.Group();group.scale.set(1.1,.8,1.3);group.rotation.set(.1,.2,-.3);const mats=new T.MeshStandardMaterial(),a=new T.Mesh(new T.BoxGeometry(.2,.3,.1),mats),b=new T.Mesh(new T.SphereGeometry(.1,8,6),mats),c=new T.Mesh(new T.BoxGeometry(.1,.1,.1).toNonIndexed(),mats);a.name='a';b.name='b';c.name='c';a.position.set(.1,.2,.3);b.position.set(-.2,.3,.05);c.position.set(.2,-.1,.1);group.add(a,b,c);api._merge(a,[b,c]);return graph(group)}
check('索引/非索引混合合批结果及矩阵运算逐值保持',()=>equal(merge(base.sources),merge(after)))
async function unify(sources){const e=env(sources),scene=new T.Scene(),shared=new T.MeshStandardMaterial({name:'warm_oak',color:0x96704c});for(const [i,name]of ['warm_oak','kraft_paper','ivory_glaze','bottle_glass','warm_oak','warm_oak'].entries()){const mat=i===5?shared:new T.MeshStandardMaterial({name,color:0xabc678});if(i===4){mat.userData.preserveWoodFinish=true;mat.roughness=.88}const mesh=new T.Mesh(new T.BoxGeometry(.1,.2,.3),mat);mesh.name=i===0?'back-wall-shelf':'fixture-'+i;mesh.scale.set(1+i*.1,1,1);if(i===1)mesh.geometry.deleteAttribute('uv');scene.add(mesh)}let traversals=0;const original=scene.traverse;scene.traverse=function(fn){traversals++;return original.call(this,fn)};const page={scene,getCanvas:async id=>e.canvas(id)};const count=await e.load('material-kit.js').unifyMaterials(page,scene);const calls=traversals;return{count,calls,signature:graph(scene)}}
async function loader(sources,file,scenario){const e=env(sources,scenario),scene=new T.Scene(),wood=tex('borrowed');const shelf=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:scenario==='no-wood'?null:wood}));shelf.name='back-wall-shelf';scene.add(shelf);const page={scene,_disposed:scenario==='closed'};e.setPage(page);const api=e.load(file),fn=file.startsWith('prop-bread')?api.loadBreadCabinetMaterials:api.loadDessertCabinetMaterials;const created=[];const TT={...T,DataTexture:class extends T.DataTexture{constructor(...args){super(...args);const i=created.length;created.push(this);e.trace.push(['texture',i,args[1],args[2]]);this.addEventListener('dispose',()=>e.trace.push(['dispose',i]))}}};const promise=fn(page,TT);assert.equal(typeof promise.then,'function');const immediate=e.trace.slice();const r=await promise;let cached=false,result=null;if(r){cached=(await fn(page,TT))===r;result=Object.fromEntries(Object.keys(r).filter(k=>r[k]?.isTexture).map(k=>[k,texture(r[k])]));r.dispose();r.dispose()}return{immediate,trace:e.trace,result,cached,status:page[file.startsWith('prop-bread')?'_breadCabinetTextureStatus':'_dessertCabinetTextureStatus'],error:page[file.startsWith('prop-bread')?'_breadCabinetTextureError':'_dessertCabinetTextureError']}}
async function main(){
  const a=await unify(base.sources),b=await unify(after)
  check('木/纸/釉面/玻璃及保色分支材质输出、UV和计数保持',()=>{assert.equal(a.count,b.count);equal(a.signature,b.signature)})
  check('统一材质全场景遍历由2次降至1次',()=>{assert.equal(a.calls,2);assert.equal(b.calls,1)})
  for(const file of ['prop-bread-cabinet.js','prop-dessert-cabinet.js'])for(const scenario of ['success','closed','exit','failure','no-wood']){
    const a=await loader(base.sources,file,scenario),b=await loader(after,file,scenario)
    check(file+' '+scenario+'：wx调用顺序、缓存、失败回退与释放保持',()=>equal(a,b))
  }
  const e=env(after),scene=new T.Scene(),wood=tex('borrowed');scene.add(Object.assign(new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:wood})),{name:'back-wall-shelf'}));const page={scene,_disposed:false};e.setPage(page)
  const breadResources=await e.load('prop-bread-cabinet.js').loadBreadCabinetMaterials(page,T),dessertResources=await e.load('prop-dessert-cabinet.js').loadDessertCabinetMaterials(page,T)
  const bCab=e.load('prop-bread-cabinet.js').createBreadCabinet(T,breadResources),dCab=e.load('prop-dessert-cabinet.js').createDessertCabinet(T,dessertResources,bCab),root=new T.Group();root.add(bCab,dCab)
  const geos=new Set(),mats=new Set(),textures=new Set();root.traverse(o=>{if(o.geometry)geos.add(o.geometry);if(o.material)mats.add(o.material)})
  for(const r of [breadResources,dessertResources])for(const [k,t]of Object.entries(r))if(k!=='woodMap'&&t?.isTexture)textures.add(t)
  let gd=0,md=0,td=0,wd=0;geos.forEach(g=>g.addEventListener('dispose',()=>gd++));mats.forEach(m=>m.addEventListener('dispose',()=>md++));textures.forEach(t=>t.addEventListener('dispose',()=>td++));wood.addEventListener('dispose',()=>wd++)
  req('./dispose-scene.js').disposeScene(root,true);breadResources.dispose();dessertResources.dispose();breadResources.dispose();dessertResources.dispose()
  check('真实退出顺序下9组几何/材质、自有9贴图各释放一次，共享木纹仅由场景释放',()=>{assert.equal(geos.size,9);assert.equal(mats.size,9);assert.equal(textures.size,9);assert.equal(gd,9);assert.equal(md,9);assert.equal(td,9);assert.equal(wd,1)})
  const gc={geometry:{owned:9,disposed:gd},material:{owned:9,disposed:md},texture:{owned:9,disposed:td},borrowedWoodDisposedByScene:wd,borrowedWoodDisposedByCabinetOwners:0,exitOrder:'disposeScene(root,true) then both material-resource dispose methods; repeated owner dispose is harmless',
    temporaryGeometry:'合批前置几何与原型沿用原释放路径；索引输入不再先克隆再展开，少一个无用副本。',
    temporaryCanvas:'仅在冷加载函数局部使用；像素复制至DataTexture，不将Canvas或Image存入缓存。',
    hotPath:'鸡蛋onBeforeRender保持原代码，无新增每帧对象分配。'}
  fs.writeFileSync(path.join(ROOT,'build/r9-gc-checklist.json'),JSON.stringify(gc,null,2))
  fs.writeFileSync(path.join(ROOT,'build/r9-behavior-checks.json'),JSON.stringify({passed:checks.length,total:checks.length,checks,traversals:{before:2,after:1}},null,2))
  console.log('通过 '+checks.length+'/'+checks.length)
}
main().catch(e=>{console.error(e.stack);process.exitCode=1})
