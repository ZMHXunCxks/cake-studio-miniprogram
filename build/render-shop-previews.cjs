// Render production models into catalog thumbnails using headless Edge.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const os = require('node:os')
const { spawn } = require('node:child_process')
const root = path.resolve(__dirname, '../miniprogram')
const { CATALOG } = require('../miniprogram/core/catalog.js')
const args = process.argv.slice(2)
const outputArg = args.indexOf('--out')
const outputDir = outputArg >= 0 ? path.resolve(args[outputArg + 1]) : path.resolve(__dirname, 'shop-previews-preview')
const keys = args.filter((arg, i) => arg !== '--out' && (outputArg < 0 || i !== outputArg + 1))
const protectedKeys = new Set(['wallArt', 'catCloseArt', 'catLoungeArt', 'catPhoto1Art', 'catPhoto2Art', 'catPhoto3Art'])
const products = CATALOG.filter(item => !protectedKeys.has(item.key) && (!keys.length || keys.includes(item.key)))
if (outputArg >= 0 && (!args[outputArg + 1] || args[outputArg + 1].startsWith('--'))) throw new Error('--out requires a directory')
if (!products.length || products.some(item => protectedKeys.has(item.key))) throw new Error('No eligible catalog products selected')
const unknownKeys = keys.filter(key => !CATALOG.some(item => item.key === key) || protectedKeys.has(key))
if (unknownKeys.length) throw new Error('Unknown or protected product keys: ' + unknownKeys.join(', '))
const entry = 'pages/kitchen/core/'
const moduleFiles = [
  ['cake-decor.js', path.join(root, entry, 'cake-decor.js')],
  ['scene-decor.js', path.join(root, entry, 'scene-decor.js')],
  ['fruit-models.js', path.join(root, entry, 'fruit-models.js')],
  ['dispose-scene.js', path.join(root, entry, 'dispose-scene.js')],
  ['canvas-image.js', path.join(root, entry, 'canvas-image.js')],
  ['kitchen-assets.js', path.join(root, entry, 'kitchen-assets.js')],
  ['render-style.js', path.join(root, entry, 'render-style.js')],
  ['cake-geometry.js', path.join(root, entry, 'cake-geometry.js')],
  ['decor-positions.js', path.join(root, 'core', 'decor-positions.js')],
  ['gltf-loader.js', path.join(root, entry, '../libs/gltf-loader.js')],
  ['gltf-geometry-utils.js', path.join(root, entry, '../libs/gltf-geometry-utils.js')]
]
const factory = moduleFiles.map(([name, file]) => JSON.stringify(name) + ':function(require,module,exports){\n' +
  fs.readFileSync(file, 'utf8') + '\n}').join(',\n')
const script = `
const factories={${factory}};
const cache={};
function require(name){
 if(name.endsWith('three.js'))return THREE;
 name=name.split('/').pop();
 if(cache[name])return cache[name].exports;
 const module={exports:{}};cache[name]=module;
 factories[name](require,module,module.exports);return module.exports;
}
async function main(){
 const items=${JSON.stringify(products)};
 const {createDecorationModel}=require('cake-decor.js');
 const {createFruitModel}=require('fruit-models.js');
 const {applyDecor}=require('scene-decor.js');
 const load=url=>new Promise((resolve,reject)=>new THREE.TextureLoader().load(url,map=>{map.colorSpace=THREE.SRGBColorSpace;resolve(map)},undefined,reject));
 const plaque=await load('/images/shop/birthday-label.png');
 const fruitAtlas=await load('/pages/kitchen/images/fruit-toppings.png');
 const {createAssetKit}=require('kitchen-assets.js'); const {GLTFLoader}=require('gltf-loader.js');
 const kit=createAssetKit((await new GLTFLoader().parseAsync(await (await fetch('/pages/kitchen/models/kitchen-kit.glb')).arrayBuffer(),'' )).scene);
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 renderer.setSize(256,256);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0x82705b);
 require('render-style.js').configureRenderer(renderer);
 require('render-style.js').lightKitchen(scene);
 const shadowSize=64,shadowBytes=new Uint8Array(shadowSize*shadowSize*4);
 for(let y=0;y<shadowSize;y++)for(let x=0;x<shadowSize;x++){
  const r=Math.hypot((x+.5)/shadowSize*2-1,(y+.5)/shadowSize*2-1);
  shadowBytes.set([45,31,21,Math.round(Math.pow(Math.max(0,1-r),1.8)*112)],4*(y*shadowSize+x));
 }
 const shadowMap=new THREE.DataTexture(shadowBytes,shadowSize,shadowSize,THREE.RGBAFormat);
 shadowMap.colorSpace=THREE.NoColorSpace;shadowMap.needsUpdate=true;
 const camera=new THREE.PerspectiveCamera(38,1,.0001,100);
 for(const item of items){
  let model;
 if(item.cat==='deco')model=createDecorationModel(item.key,plaque);
  else if(item.cat==='filling')model=createFruitModel(item.key,fruitAtlas,false);
  else{
   const group=new THREE.Group();applyDecor(THREE,group,{[item.key]:true},{},kit);
   model=group.getObjectByName(item.key);group.remove(model);model.position.set(0,0,0);
  }
  scene.add(model);scene.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model);
  const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const shadowWidth=Math.max(size.x,size.z,size.y*.56,.03)*1.45;
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(shadowWidth,shadowWidth*.82),new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,toneMapped:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.set(center.x,box.min.y-.0015,center.z);scene.add(shadow);
  const distance=Math.max(size.x,size.y,size.z)*(item.cat==='filling'?1.48:1.88);
  const direction=item.cat==='env'?new THREE.Vector3(.16,.10,1):item.cat==='filling'?new THREE.Vector3(.32,.55,1):new THREE.Vector3(.32,.27,1);
  camera.position.copy(center).addScaledVector(direction.normalize(),distance);
  camera.lookAt(center);
  renderer.render(scene,camera);
  await fetch('/result/'+item.key,{method:'POST',body:renderer.domElement.toDataURL('image/jpeg',.88).split(',')[1]});
  const image=new Image();image.src=renderer.domElement.toDataURL();image.title=item.name;document.body.append(image);
  scene.remove(model,shadow);shadow.geometry.dispose();shadow.material.dispose();
 }
 shadowMap.dispose();kit.dispose();
 await fetch('/complete',{method:'POST'});
}
main().catch(error=>fetch('/error',{method:'POST',body:error.stack||String(error)}));
`
fs.mkdirSync(outputDir,{recursive:true})
let browser
const browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'cake-thumbnails-'))
const generated = new Set()
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  if (request.method === 'POST') {
    let body = ''
    request.on('data', chunk => { body += chunk })
    request.on('end', () => {
      if (url.pathname.startsWith('/result/')) {
        const key = url.pathname.split('/').pop()
        if (products.some(item => item.key === key) && !protectedKeys.has(key)) {
          fs.writeFileSync(path.join(outputDir, key + '.jpg'), Buffer.from(body, 'base64'))
          generated.add(key)
        } else {
          response.statusCode = 400
        }
      }
      response.end('ok')
      if (url.pathname === '/error') { console.error(body); finish(1) }
      if (url.pathname === '/complete') {
        const missing = products.map(item => item.key).filter(key => !generated.has(key))
        console.log(JSON.stringify({ outputDir, rendered: generated.size, expected: products.length, missing, protectedArtworkWritten: false }, null, 2))
        finish(generated.size === products.length ? 0 : 1)
      }
    })
    return
  }
  if (url.pathname === '/') {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end('<!doctype html><html><body style="background:#82705b"><script src="/pages/kitchen/libs/three.js"></script><script>' + script + '</script></body></html>')
    return
  }
  const file = path.resolve(root, '.' + decodeURIComponent(url.pathname))
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) { response.statusCode = 404; response.end(); return }
  response.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.png') ? 'image/png' : 'image/jpeg')
  response.end(fs.readFileSync(file))
})
let finished = false
function finish(code) {
  if (finished) return
  finished = true
  if (browser) browser.kill()
  server.close()
  process.exitCode = code
  clearTimeout(deadline)
}
const deadline = setTimeout(() => { console.error('Thumbnail render timed out'); finish(1) }, 60000)
server.listen(0, '127.0.0.1', () => {
  const port = server.address().port
  browser = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-networking',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--user-data-dir=' + browserProfile,
    'http://127.0.0.1:' + port
  ], { stdio: 'ignore', windowsHide: true })
  browser.on('error', error => { console.error(error.message); finish(1) })
})
