const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),Module=require('module');
const THREE=require('../miniprogram/pages/kitchen/libs/three.js'),file=path.resolve(__dirname,'../miniprogram/pages/kitchen/core/light-patch.js');
const original=new Module(file,module);original.filename=file;original.paths=module.paths;original._compile(fs.readFileSync(path.join(__dirname,'r12-light-patch-before.txt'),'utf8'),file);
const current=require(file),before=original.exports.addWallGlow(new THREE.Scene(),4.4,2.65,-1.497),after=current.addWallGlow(new THREE.Scene(),4.4,2.65,-1.497),a=before.texture.image,b=after.texture.image,checks=[];
function check(name,run){try{run();checks.push({name,pass:true})}catch(e){checks.push({name,pass:false,error:e.message})}}
check('左边缘所有像素透明度为0',()=>{for(let j=0;j<b.height;j++)assert.equal(b.data[j*b.width*4+3],0)});
check('0.35m渐入带外颜色与强度逐字节一致',()=>{for(let j=0;j<b.height;j++)for(let i=0;i<b.width;i++){const k=(j*b.width+i)*4;for(let c=0;c<3;c++)assert.equal(b.data[k+c],a.data[k+c]);if(i/(b.width-1)*4.4>=.35)assert.equal(b.data[k+3],a.data[k+3])}});
check('暖光范围、尺寸及叠加方式不变',()=>{assert.deepEqual(after.mesh.geometry.parameters,before.mesh.geometry.parameters);assert.deepEqual(after.mesh.position.toArray(),before.mesh.position.toArray());assert.equal(after.material.blending,before.material.blending)});
check('左边缘向内第一列不存在突跳',()=>{for(let j=0;j<b.height;j++)assert.ok(b.data[(j*b.width+1)*4+3]<=1)});
check('桌面光斑完全不变',()=>{assert.deepEqual(current.addSunPatch(new THREE.Scene(),.906,-.08).texture.image.data,original.exports.addSunPatch(new THREE.Scene(),.906,-.08).texture.image.data)});
const report={passed:checks.filter(c=>c.pass).length,total:checks.length,checks};fs.writeFileSync(path.join(__dirname,process.argv.includes('--before')?'r12-fade-before.json':'r12-fade-after.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));process.exitCode=report.passed===report.total?0:1;
