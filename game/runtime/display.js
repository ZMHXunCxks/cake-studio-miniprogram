const THREE = require('../pages/kitchen/libs/three.js')
const adapter = require('../pages/kitchen/core/gl-adapter.js')
const { configureRenderer } = require('../pages/kitchen/core/render-style.js')
const {correctScene}=require('./lighting.js')
const makeUI = require('./ui.js')
const bindInput = require('./input.js')

module.exports = function createDisplay(platform,bootTime) {
  const metrics=require('./metrics.js')(bootTime)
  const { screen, native, top, offscreen } = platform
  adapter.patchGlobals()
  adapter.patchCanvas(screen)
  if (!screen.requestAnimationFrame && typeof requestAnimationFrame==='function') {
    screen.requestAnimationFrame = fn => requestAnimationFrame(fn)
    screen.cancelAnimationFrame = id => cancelAnimationFrame(id)
  }
  const gl=adapter.patchGL(screen.getContext('webgl',{alpha:false,antialias:true,powerPreference:'high-performance'}))
  if(!gl)throw Error('小游戏未能创建 WebGL 画布')
  const renderer=new THREE.WebGLRenderer({canvas:screen,context:gl,alpha:false,antialias:true})
  configureRenderer(renderer)
  const surface=offscreen(),ctx=surface.getContext('2d')
  const uiScene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1,1,1,-1,0,2)
  camera.position.z=1
  function plane(canvas) {
    const map=new THREE.CanvasTexture(canvas)
    // UI 画布已是最终显示色。直接采样，避免 WebGL1 未做 sRGB 解码时再次编码。
    map.colorSpace=THREE.NoColorSpace
    map.generateMipmaps=false
    map.minFilter=THREE.LinearFilter
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
      uniforms:{surface:{value:map}},
      vertexShader:'varying vec2 vTex; void main(){ vTex=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:'uniform sampler2D surface; varying vec2 vTex; void main(){ gl_FragColor=texture2D(surface,vTex); }',
      transparent:true,depthTest:false,depthWrite:false,toneMapped:false
    }))
    mesh.frustumCulled=false
    uiScene.add(mesh)
    return mesh
  }
  const layer=plane(surface),meter=offscreen(),readout=plane(meter)
  readout.renderOrder=2
  // 3D 区域中间透明时只合成上下操作栏，跳过厨房上方的透明像素。
  const full=layer.geometry,bands=new THREE.BufferGeometry()
  const positions=new THREE.BufferAttribute(new Float32Array(24),3)
  const uvs=new THREE.BufferAttribute(new Float32Array(16),2)
  bands.setAttribute('position',positions)
  bands.setAttribute('uv',uvs)
  bands.setIndex([0,1,2,2,1,3,4,5,6,6,5,7])
  function setBand(i,bottom,top){
    positions.setXYZ(i,-1,2*bottom-1,0);positions.setXYZ(i+1,1,2*bottom-1,0)
    positions.setXYZ(i+2,-1,2*top-1,0);positions.setXYZ(i+3,1,2*top-1,0)
    uvs.setXY(i,0,bottom);uvs.setXY(i+1,1,bottom)
    uvs.setXY(i+2,0,top);uvs.setXY(i+3,1,top)
  }
  function compose(pg,r){
    const d=pg.data
    const separate=pg.scene&&d.ready&&!d.error&&!d.renderPaused&&!ui.photo&&!ui.stats&&!ui.message&&
      !d.resultModalOpen&&!d.scoreDetailsOpen&&!d.orderDetailsOpen&&!d.pendingMaterial
    layer.geometry=separate?bands:full
    if(separate){
      setBand(0,0,1-r.bottom/H);setBand(4,1-r.top/H,1)
      positions.needsUpdate=uvs.needsUpdate=true
    }
  }
  let W,H,ratio,scheduled=false,dirty=true,meterDirty=true,paused=false,toastTimer
  const display={renderer,metrics,prepareRoom,resize,viewport,present,invalidate,release,
    rectFor:id=>ui.rects[id],meterChanged:()=>{meterDirty=true},
    toast(title,duration=1800){ui.message=title;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{ui.message='';invalidate()},duration);invalidate()},
    photo(opts){ui.retryPhoto(opts.current);ui.photo={list:opts.urls,index:Math.max(0,opts.urls.indexOf(opts.current))};invalidate()},
    enter(){metrics.entry();ui.stats=null;ui.photo=null;ui.message='';ui.hits=[];ui.pressed=null;dirty=true;meterDirty=true},
    pause(){metrics.pause();paused=true},
    resume(){paused=false;resize();invalidate()}
  }
  const ui=makeUI(platform,display,ctx)
  display.ui=ui
  try { ui.hand=native.loadFont?.('pages/kitchen/OrderHand.ttf') } catch(e) { console.warn('手写字体加载失败',e) }
  function resize(){
    const info=platform.wx.getWindowInfo()
    W=Math.round(info.windowWidth);H=Math.round(info.windowHeight)
    ratio=Math.min(2,info.pixelRatio||1)
    let capsule
    try{capsule=native.getMenuButtonBoundingClientRect?.()}catch(e){}
    const safeTop=Math.max(info.safeArea?.top||0,info.statusBarHeight||0)
    ui.size(W,H,Math.max(capsule?.bottom||0,safeTop+36)+6,Math.max(4,H-(info.safeArea?.bottom||H)))
    if(surface.width!==Math.floor(W*ratio)||surface.height!==Math.floor(H*ratio)){
      renderer.setPixelRatio(ratio)
      renderer.setSize(W,H,false)
      surface.width=Math.floor(W*ratio);surface.height=Math.floor(H*ratio)
      ctx.scale(ratio,ratio)
    }
    dirty=meterDirty=true
    invalidate()
  }
  function viewport(page){return ui.layout(page).view}
  async function prepareRoom(scene,view,page){
    correctScene(scene)
    // 在首次提交前分批上传，避免纹理与程序编译全部挤在第一帧。
    const loaded=new Set()
    scene.traverseVisible(node=>{
      const mat=node.material
      if(!mat)return
      for(const m of Array.isArray(mat)?mat:[mat]){
        for(const map of [m.map,m.normalMap,m.roughnessMap,m.aoMap,m.bumpMap]){
          if(!map?.image||loaded.has(map)||map.isRenderTargetTexture)continue
          loaded.add(map)
        }
      }
    })
    let last=Date.now()
    for(const map of loaded){
      renderer.initTexture(map)
      if(Date.now()-last>=(page.preloading||page._hidden?12:24)){
        await new Promise(resolve=>setTimeout(resolve,0))
        if(page._disposed)return
        last=Date.now()
      }
    }
    renderer.compile(scene,view)
  }
  function release(page){
    // 共用主画布，页面只释放自己的几何体、材质和贴图。
    renderer.renderLists.dispose()
    if(top()===page)invalidate()
  }
  function invalidate(){
    dirty=true
    if(paused||scheduled||!top())return
    if(top().stopLoop&&!top().data.renderPaused&&top().data.ready&&!top().data.error)return
    scheduled=true
    const draw=()=>{
      scheduled=false
      if(!paused&&dirty&&top())present(top())
    }
    if(screen.requestAnimationFrame)screen.requestAnimationFrame(draw)
    else setTimeout(draw,16)
  }
  function paintMeter(page) {
    const b=ui.meter
    readout.visible=!!b
    if(!b||!meterDirty)return
    meterDirty=false
    const width=Math.round(b.w*ratio),height=Math.round(b.h*ratio)
    if(meter.width!==width||meter.height!==height){
      meter.width=width;meter.height=height
      meter.getContext('2d').scale(ratio,ratio)
    }
    ui.drawMeter(meter.getContext('2d'),page,b)
    readout.scale.set(b.w/W,b.h/H,1)
    readout.position.set((2*b.x+b.w)/W-1,1-(2*b.y+b.h)/H,0)
    readout.material.uniforms.surface.value.needsUpdate=true
  }
  function present(page){
    if(paused||page!==top()||page._disposed)return
    const r=viewport(page)
    if(dirty){
      if(page.scene)correctScene(page.scene)
      compose(page,r)
      dirty=false
      ui.draw(page)
      layer.material.uniforms.surface.value.needsUpdate=true
      meterDirty=true
    }
    renderer.setScissorTest(false)
    renderer.setViewport(0,0,W,H)
    if(page.scene && page.camera && page.data.ready && !page.data.error){
      const y=H-r.top-r.height
      renderer.setViewport(0,y,r.width,r.height)
      renderer.setScissor(0,y,r.width,r.height)
      renderer.setScissorTest(true)
      renderer.render(page.scene,page.camera)
      if(page.pendingPortrait&&page.data.phase==='result'){
        const work=page.pendingPortrait
        page.pendingPortrait=null
        try{
          // 先读取干净的三维视口，再合成上层按钮。只在出品时读取一次。
          const w=Math.round(r.width*ratio),h=Math.round(r.height*ratio)
          const pixels=new Uint8Array(w*h*4)
          gl.readPixels(0,Math.round(y*ratio),w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
          const shot=offscreen({width:384,height:Math.round(h*384/w)})
          const ctx=shot.getContext('2d'),img=ctx.createImageData(shot.width,shot.height)
          for(let j=0;j<shot.height;j++)for(let i=0;i<shot.width;i++){
            const src=4*((h-1-Math.floor(j*h/shot.height))*w+Math.floor(i*w/shot.width))
            const dst=4*(j*shot.width+i)
            for(let k=0;k<3;k++)img.data[dst+k]=pixels[src+k]
            img.data[dst+3]=255
          }
          ctx.putImageData(img,0,0)
          work.image=shot.toDataURL('image/jpeg',.83)
        }catch(e){display.toast('图片未保存，改留制作记录')}
        const book=require('./souvenir.js')
        if(book.collect(platform.wx,work)&&page.quick)book.save(platform.wx,'practice',null)
      }
      renderer.setScissorTest(false)
      renderer.setViewport(0,0,W,H)
    }
    else {
      renderer.setClearColor(0x302117,1)
      renderer.clear()
    }
    paintMeter(page)
    renderer.autoClear=false
    try {renderer.render(uiScene,camera)} finally {renderer.autoClear=true}
    metrics.frame(page)
  }
  display.cancelInput=bindInput(platform,ui,display)
  resize()
  return display
}
