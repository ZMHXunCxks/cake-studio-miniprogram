// Render production models into catalog thumbnails using headless Edge.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const os = require('node:os')
const { spawn } = require('node:child_process')
const root = path.resolve(__dirname, '../miniprogram')
const { CATALOG } = require('../miniprogram/core/catalog.js')
const keys = process.argv.slice(2)
const products = CATALOG.filter(item => !['catCloseArt', 'catLoungeArt'].includes(item.key) && (!keys.length || keys.includes(item.key)))
const entry = 'pages/kitchen/core/'
const moduleNames = ['cake-decor.js', 'scene-decor.js', 'fruit-models.js', 'dispose-scene.js', 'canvas-image.js', 'kitchen-assets.js', 'render-style.js', '../libs/gltf-loader.js', '../libs/gltf-geometry-utils.js']
const factory = moduleNames.map(name => JSON.stringify(path.basename(name)) + ':function(require,module,exports){\n' +
  fs.readFileSync(path.join(root, entry, name), 'utf8') + '\n}').join(',\n')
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
 const photoTextures={catCloseArt:await load('/images/shop/cat-close.jpg'),catLoungeArt:await load('/images/shop/cat-lounge.jpg')};
 const {createAssetKit}=require('kitchen-assets.js'); const {GLTFLoader}=require('gltf-loader.js');
 const kit=createAssetKit((await new GLTFLoader().parseAsync(await (await fetch('/pages/kitchen/models/kitchen-kit.glb')).arrayBuffer(),'' )).scene);
 const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
 renderer.setSize(192,192);
 const scene=new THREE.Scene();scene.background=new THREE.Color(0xf1ebde);
 require('render-style.js').configureRenderer(renderer);
 require('render-style.js').lightKitchen(scene);
 const camera=new THREE.PerspectiveCamera(38,1,.0001,100);
 for(const item of items){
  let model;
  if(item.cat==='deco')model=createDecorationModel(item.key,plaque);
  else if(item.cat==='filling')model=createFruitModel(item.key,null,false);
  else{
   const group=new THREE.Group();applyDecor(THREE,group,{[item.key]:true},photoTextures,kit);
   model=group.getObjectByName(item.key);group.remove(model);model.position.set(0,0,0);
  }
  scene.add(model);scene.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model);
  const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const distance=Math.max(size.x,size.y,size.z)*1.88;
  const direction=item.cat==='env'?new THREE.Vector3(.16,.10,1):new THREE.Vector3(.32,.27,1);
  camera.position.copy(center).addScaledVector(direction.normalize(),distance);
  camera.lookAt(center);
  renderer.render(scene,camera);
  await fetch('/result/'+item.key,{method:'POST',body:renderer.domElement.toDataURL('image/jpeg',.9).split(',')[1]});
  const image=new Image();image.src=renderer.domElement.toDataURL();image.title=item.name;document.body.append(image);
  scene.remove(model);
 }
 await fetch('/complete',{method:'POST'});
}
main().catch(error=>fetch('/error',{method:'POST',body:error.stack||String(error)}));
`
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
        if (CATALOG.some(item => item.key === key)) {
          fs.writeFileSync(path.join(root, 'images/shop', key + '.jpg'), Buffer.from(body, 'base64'))
          generated.add(key)
        }
      }
      response.end('ok')
      if (url.pathname === '/error') { console.error(body); finish(1) }
      if (url.pathname === '/complete') {
        console.log('Rendered', generated.size, 'catalog models')
        finish(generated.size === products.length ? 0 : 1)
      }
    })
    return
  }
  if (url.pathname === '/') {
    response.setHeader('Content-Type', 'text/html; charset=utf-8')
    response.end('<!doctype html><html><body style="background:#f1ebde"><script src="/pages/kitchen/libs/three.js"></script><script>' + script + '</script></body></html>')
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
