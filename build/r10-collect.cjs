// R10 evidence only. No application source is modified. Run from project root.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const acorn = require('./node_modules/acorn');
const automator = require('./node_modules/miniprogram-automator');
const { restoreVerificationStorage } = require('./restore-verification-storage.cjs');
const root = path.resolve(__dirname, '..');
const after = process.argv.includes('--after');
const fill2Only = process.argv.includes('--fill2-only');
const prefix = fill2Only ? 'r10-fill2-' : after ? 'r10-after-' : 'r10-';
const out = name => path.join(__dirname, prefix + name);
const json = (name, value) => fs.writeFileSync(out(name), JSON.stringify(value, null, 2));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function files(dir) { return fs.readdirSync(dir, { withFileTypes:true }).flatMap(e => e.isDirectory() ? files(path.join(dir,e.name)) : [path.join(dir,e.name)]); }
function hashes() { return Object.fromEntries(files(path.join(root,'miniprogram')).map(f => [path.relative(root,f).replace(/\\/g,'/'),crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')])); }
function staticMap() {
  const base = path.join(root,'miniprogram/pages/kitchen');
  const writes=[],calls=[],positions=[];
  for (const file of files(base).filter(f=>f.endsWith('.js')&&!f.includes(path.sep+'libs'+path.sep))) {
    const source=fs.readFileSync(file,'utf8'),lines=source.split(/\r?\n/);
    const ast=acorn.parse(source,{ecmaVersion:'latest',sourceType:'script',locations:true});
    const ref=node=>source.slice(node.start,node.end);
    const row=(node,owner)=>({file:path.relative(root,file).replace(/\\/g,'/'),line:node.loc.start.line,function:owner,code:lines[node.loc.start.line-1].trim()});
    function walk(node,owner='module') {
      if(!node||typeof node!=='object')return;
      if(node.type==='Property'&&node.value&&/Function/.test(node.value.type))owner=node.key.name||node.key.value||owner;
      if(node.type==='FunctionDeclaration')owner=node.id.name;
      if(node.type==='AssignmentExpression'&&/\bbag\.visible\b/.test(ref(node.left))) writes.push({...row(node,owner),assigned:ref(node.right)});
      if(node.type==='CallExpression') {
        const callee=ref(node.callee);
        if(/resetRosetteMotion$|beginPipeStage$/.test(callee))calls.push({...row(node,owner),call:ref(node)});
        if(/\bbag\.(position|rotation|quaternion|scale)\./.test(callee))positions.push({...row(node,owner),call:ref(node)});
      }
      for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)) {
        if(Array.isArray(value))for(const v of value)walk(v,owner);
        else if(value&&typeof value==='object')walk(value,owner);
      }
    }
    walk(ast);
  }
  const evidence={generatedAt:new Date().toISOString(),scope:'Static AST scan of all kitchen JavaScript excluding libs; application source unchanged',writes,calls,positions,
    initialState:{file:'miniprogram/pages/kitchen/core/scene-kitchen.js',line:524,note:'THREE.Group defaults visible=true; position set at 525; scene.add at 527; runtime capture verifies final GLB children and bounds'},
    visibilityConditions:{paintCream:'pipe mode + valid raycast UV + not reworking; bag.visible=true',advanceCreamStroke:after?'fill1/2 release returns visible idle; coatPipe keeps hide behavior':'release reaches 180ms => bag.visible=false; inactive >120ms starts release',resetRosetteMotion:'visible=showBag; clears creamStroke/pipeMotion/queue; restores home position/rotation/scale',beginPipeStage:after?'fill1/2 resets bag and positions visible idle in current camera':'resets masks/progress; DOES NOT reset/show/reposition bag',startRosette:'shows bag',advanceRosette:'hides bag at end of flower',preview:'hides bag and other tools only in preview scene'},
    phaseTiming:{file:'miniprogram/pages/kitchen/kitchen.js',lines:[69,70,228],note:'slice and fill1Pipe share PHASE_CUES; advancePhase uses direct setData for same cue, no fade timer on normal transition'},
    hypotheses:['visible flag/parent/child/material state','bagHome outside close-up camera frustum','release hides bag; later stage entry does not reset','late async callbacks/state races']};
  json('bag-visibility-map.json',evidence);
}
async function until(m,fn,label,ms=20000) { const start=Date.now();while(Date.now()-start<ms){const v=await m.evaluate(fn);if(v)return v;await delay(100);}throw Error('Timeout: '+label); }
async function read(m,label) { return m.evaluate(label=>getCurrentPages().pop()._r10.read(label),label); }
async function shot(m,name) { await m.evaluate(()=>{const p=getCurrentPages().pop();p.contactShadows?.update();p.webglRenderer.render(p.scene,p.camera)});await m.screenshot({path:out(name+'.png')});return 'build/'+prefix+name+'.png'; }
async function touch(m,end=false) {
  return m.evaluate(end=>{
    const p=getCurrentPages().pop();
    if(end){p.onTouchEnd({type:'touchend'});return {ended:true};}
    const mesh=p.currentTargets().find(t=>t.kind==='disc').ridge;
    p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld(true);
    const point=mesh.getWorldPosition(p.bag.position.clone()).project(p.camera);
    const x=(point.x*.5+.5)*p.width,y=(-point.y*.5+.5)*p.height;
    const result=p.assemblyHit({x,y});
    if(!result)throw Error('R10 fixture did not hit target through real raycast');
    p.onTouchStart({touches:[{clientX:p.canvasRect.left+x,clientY:p.canvasRect.top+y}]});
    return {x,y,hit:result.hit.point.toArray(),gesture:p.gesture&&p.gesture.kind};
  },end);
}
(async()=>{
  staticMap();
  const beforeHashes=hashes();
  const report={startedAt:new Date().toISOString(),scope:'R10 diagnosis only',fixture:'Each cycle restores slice checkpoint (0 cuts) with production restoreCheckpoint; both 3.4s cuts run on real render loop via onSliceTap; no manual advanceCut/time acceleration; touch handlers use production raycast. Earlier weighing/baking is not replayed.',cycles:[],exceptions:[],screenshots:[]};
  const m=await automator.connect({wsEndpoint:'ws://127.0.0.1:9420'});
  let backup;
  try {
    m.on('exception',e=>report.exceptions.push(e));
    report.device=await m.systemInfo();
    backup=await m.evaluate(()=>({storage:Object.fromEntries(wx.getStorageInfoSync().keys.map(k=>[k,wx.getStorageSync(k)])),globalSave:JSON.parse(JSON.stringify(getApp().globalData.save)),page:{route:getCurrentPages().pop().route,phase:getCurrentPages().pop().data.phase}}));
    json('storage-before.json',backup);
    report.originalPage=backup.page;
    let page=await m.currentPage();
    if(page.path!=='pages/kitchen/kitchen')page=await m.reLaunch('/pages/kitchen/kitchen');
    await until(m,()=>{const p=getCurrentPages().pop();return p.data.ready&&p.scene&&p.bag},'scene ready');
    report.runtimeInstrumentation=await m.evaluate(()=>{
      const p=getCurrentPages().pop(),trace=[],start=Date.now();
      const r=p._r10={trace,cycle:0,source:'render-loop'};
      r.read=label=>{
        p.scene.updateMatrixWorld(true);p.camera.updateMatrixWorld(true);
        const b=p.bag,min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];let meshes=0,hiddenChildren=[];
        b.traverse(o=>{if(!o.isMesh)return;meshes++;if(!o.visible)hiddenChildren.push(o.name);if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();const bb=o.geometry.boundingBox;for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){const v=b.position.clone().set(x,y,z).applyMatrix4(o.matrixWorld).project(p.camera);for(let i=0;i<3;i++){const n=[v.x,v.y,v.z][i];min[i]=Math.min(min[i],n);max[i]=Math.max(max[i],n);}}});
        let parentVisible=true;for(let o=b;o;o=o.parent)if(!o.visible)parentVisible=false;
        const boxCenter=b.position.clone().set(0,0,0);let minWorld=[Infinity,Infinity,Infinity],maxWorld=[-Infinity,-Infinity,-Infinity];
        b.traverse(o=>{if(!o.isMesh)return;const bb=o.geometry.boundingBox;for(const x of [bb.min.x,bb.max.x])for(const y of [bb.min.y,bb.max.y])for(const z of [bb.min.z,bb.max.z]){const v=b.position.clone().set(x,y,z).applyMatrix4(o.matrixWorld);for(let i=0;i<3;i++){const n=[v.x,v.y,v.z][i];minWorld[i]=Math.min(minWorld[i],n);maxWorld[i]=Math.max(maxWorld[i],n)}}});
        boxCenter.set(...minWorld.map((v,i)=>(v+maxWorld[i])/2)).project(p.camera);
        return {label,ms:Date.now()-start,cycle:r.cycle,phase:p.data.phase,sliceCount:p.data.sliceCount,visible:b.visible,parentVisible,position:b.position.toArray(),rotation:b.rotation.toArray(),scale:b.scale.toArray(),home:p.bagHome.toArray(),centerProjected:boxCenter.toArray(),camera:p.camera.position.toArray(),cameraMoving:!!p.cameraMove,cameraPhase:p.cameraPhase,transition:!!p.phaseTransition,transitionTitle:p.data.transitionTitle,creamStroke:p.creamStroke?{start:p.creamStroke.start,lastPaint:p.creamStroke.lastPaint,release:p.creamStroke.release}:null,gesture:p.gesture&&p.gesture.kind,appliedCream:p.data.appliedCream,meshes,hiddenChildren,projectedBounds:{min,max,fullyInFrame:min.every(v=>v>-1)&&max.every(v=>v<1),overlapsViewport:min[0]<=1&&max[0]>=-1&&min[1]<=1&&max[1]>=-1&&min[2]<=1&&max[2]>=-1},viewport:{width:p.width,height:p.height},assetModel:b.userData.assetModel};
      };
      let value=p.bag.visible;
      Object.defineProperty(p.bag,'visible',{configurable:true,enumerable:true,get(){return value},set(v){trace.push({event:'visible-write',cycle:r.cycle,ms:Date.now()-start,source:r.source,phase:p.data.phase,from:value,to:v,position:p.bag.position.toArray()});value=v}});
      for(const name of ['beginPipeStage','resetRosetteMotion','paintCream','advanceCreamStroke','advancePhase','restoreCheckpoint','onTouchStart','onTouchEnd']) {
        const original=p[name];p[name]=function(...args){const previous=r.source;r.source=name;const log=['beginPipeStage','resetRosetteMotion','advancePhase'].includes(name);if(log)trace.push({event:'call',name,cycle:r.cycle,phase:p.data.phase,visible:p.bag.visible,argument:name==='advancePhase'?args[0]:args[0]});try{return original.apply(this,args)}finally{r.source=previous;if(log)trace.push({event:'return',name,cycle:r.cycle,phase:p.data.phase,visible:p.bag.visible,position:p.bag.position.toArray()})}};
      }
      return {installed:true,initial:r.read('original'),writes:'visible setter logging only; no replacement visibility logic',methods:'wrappers delegate to original production implementations'};
    });
    for(let i=1;i<=(fill2Only?0:10);i++) {
      const cycle={id:i,startedAt:new Date().toISOString(),samples:[]};
      await m.evaluate(async id=>{
        const p=getCurrentPages().pop();p._r10.cycle=id;p.onRestart();p.finishPhaseTransition(true);
        p.checkpoint={phase:'slice',sliceCount:0,recipe:p.data.recipe,order:p.data.order};
        await p.restoreCheckpoint();
      },i);
      await until(m,()=>{const p=getCurrentPages().pop();return p.data.phase==='slice'&&!p.data.transitionTitle&&!p.cameraMove},'slice camera settled');
      cycle.samples.push(await read(m,'slice-start'));
      for(let cut=1;cut<=2;cut++) {
        const start=Date.now();await m.evaluate(()=>getCurrentPages().pop().onSliceTap());
        await until(m,()=>!!getCurrentPages().pop().cutMotion,'cut starts');
        await until(m,()=>{const p=getCurrentPages().pop();return !p.cutMotion&&!p.data.cutting},'real-time cut ends',10000);
        cycle.samples.push({...await read(m,'after-cut-'+cut),cutElapsedMs:Date.now()-start});
      }
      await until(m,()=>{const p=getCurrentPages().pop();return p.data.phase==='fill1Pipe'&&!p.cameraMove&&!p.data.transitionTitle},'fill1Pipe camera settled');
      cycle.samples.push(await read(m,'fill1-entry-settled'));
      if(i===1)report.screenshots.push(await shot(m,'01-entry-idle'));
      cycle.firstTouch=await touch(m);await delay(180);cycle.samples.push(await read(m,'first-touch-hold'));
      if(i===1)report.screenshots.push(await shot(m,'02-touch-visible'));
      await touch(m,true);await delay(550);cycle.samples.push(await read(m,'after-release-550ms'));
      if(i===1)report.screenshots.push(await shot(m,after?'03-release-idle':'03-release-hidden'));
      cycle.secondTouch=await touch(m);await delay(100);cycle.samples.push(await read(m,'second-touch-hold'));
      if(i===1)report.screenshots.push(await shot(m,'04-retouch-visible'));
      await touch(m,true);await delay(450);
      report.cycles.push(cycle);json('flake-log.json',report);
      console.log(JSON.stringify({cycle:i,states:cycle.samples.map(s=>({label:s.label,phase:s.phase,visible:s.visible,inFrame:s.projectedBounds.overlapsViewport})),cutsMs:cycle.samples.filter(s=>s.cutElapsedMs).map(s=>s.cutElapsedMs)}));
    }
    report.trace=await m.evaluate(()=>getCurrentPages().pop()._r10.trace);
    report.summary={completedCycles:report.cycles.length,entryVisible:report.cycles.filter(c=>c.samples.find(s=>s.label==='fill1-entry-settled').visible).length,entryInFrame:report.cycles.filter(c=>c.samples.find(s=>s.label==='fill1-entry-settled').projectedBounds.overlapsViewport).length,entryFullyInFrame:report.cycles.filter(c=>c.samples.find(s=>s.label==='fill1-entry-settled').projectedBounds.fullyInFrame).length,firstTouchVisible:report.cycles.filter(c=>c.samples.find(s=>s.label==='first-touch-hold').visible).length,releasedVisible:report.cycles.filter(c=>c.samples.find(s=>s.label==='after-release-550ms').visible).length,releaseFullyInFrame:report.cycles.filter(c=>c.samples.find(s=>s.label==='after-release-550ms').projectedBounds.fullyInFrame).length,secondTouchVisible:report.cycles.filter(c=>c.samples.find(s=>s.label==='second-touch-hold').visible).length};
    if(after){
      for(const c of report.cycles)for(const name of ['fill1-entry-settled','after-release-550ms']){const s=c.samples.find(s=>s.label===name);if(!s.visible||!s.projectedBounds.fullyInFrame||s.centerProjected[0]<.5||s.centerProjected[0]>.6)throw Error('R10 idle acceptance failed: cycle '+c.id+' '+name)}
      await m.evaluate(async()=>{const p=getCurrentPages().pop();p.onRestart();p.finishPhaseTransition(true);p.checkpoint={phase:'fill2Pipe',recipe:p.data.recipe,order:p.data.order,creamLayers:{fill1:'white'},fruitLayers:[{},{}]};await p.restoreCheckpoint()});
      await until(m,()=>{const p=getCurrentPages().pop();return p.data.phase==='fill2Pipe'&&p.cameraPhase==='fill2Pipe'&&!p.cameraMove},'fill2Pipe camera settled');
      report.fill2Entry=await read(m,'fill2-entry');report.screenshots.push(await shot(m,'05-fill2-idle'));
      if(!report.fill2Entry.visible||!report.fill2Entry.projectedBounds.fullyInFrame)throw Error('fill2 idle acceptance failed');
    }
  } catch(e) { report.error={message:e.message,stack:e.stack};process.exitCode=1;console.error(e.stack); }
  finally {
    if(backup)try {report.storageRestore=await restoreVerificationStorage(m,backup);}catch(e){report.storageRestore={restored:false,error:e.message};process.exitCode=1;}
    report.sourceIntegrity={unchanged:JSON.stringify(beforeHashes)===JSON.stringify(hashes()),fileCount:Object.keys(beforeHashes).length};
    report.finishedAt=new Date().toISOString();json('flake-log.json',report);await m.disconnect();
    console.log(JSON.stringify({summary:report.summary,error:report.error,storageRestore:report.storageRestore,sourceIntegrity:report.sourceIntegrity}));
  }
})();
