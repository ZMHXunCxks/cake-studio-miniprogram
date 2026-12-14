// 微信 iOS 的画布纹理采样可能直接返回 sRGB 原值。统一显式解码漫反射色，
// 再交给原版光照。法线、凹凸、高光、遮罩和二维界面不走这个色彩变换。
const T = require('../pages/kitchen/libs/three.js')
const decode = [
  '#ifdef USE_MAP',
  '  vec4 texel = texture2D(map, vMapUv);',
  '  vec3 hi = pow(max((texel.rgb + vec3(0.055))/1.055, vec3(0.0)), vec3(2.4));',
  '  vec3 lo = texel.rgb / 12.92;',
  '  diffuseColor *= vec4(mix(lo, hi, step(vec3(0.04045), texel.rgb)), texel.a);',
  '#endif'
].join('\n')
function decodeColor(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',decode)
}
const converted=new WeakSet()
function prepare(material) {
  if(!material)return
  const map=material.map
  const handle=map && !map.isDataTexture && !map.isVideoTexture &&
    (converted.has(map)||map.colorSpace===T.SRGBColorSpace)
  if(handle){
    if(!converted.has(map)){
      converted.add(map)
      map.colorSpace=T.NoColorSpace
      map.needsUpdate=true
    }
    if(material.onBeforeCompile!==decodeColor){
      material.onBeforeCompile=decodeColor
      material.needsUpdate=true
    }
  }else if(material.onBeforeCompile===decodeColor){
    delete material.onBeforeCompile
    material.needsUpdate=true
  }
}
function visit(object){
  const mat=object.material
  if(Array.isArray(mat))mat.forEach(prepare)
  else if(mat)prepare(mat)
}
function correctScene(scene){scene.traverse(visit)}
module.exports={correctScene}
