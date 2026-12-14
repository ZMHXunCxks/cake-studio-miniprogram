// 单次手势归属在按下时确定，避免滚动或按住倒料时穿透至 3D。
module.exports=function bindInput(platform,ui,display) {
  const {native,top}=platform
  let capture=null,typing=null
  const clamp=(n,max)=>Math.max(0,Math.min(max,n))
  function invoke(page,action,data={},value) {
    if(top()!==page||page._disposed||!action)return
    if(typeof action==='function')return action()
    const event={currentTarget:{dataset:data},target:{dataset:data},detail:{value}}
    if(action==='back')return platform.back()
    if(action==='keyboard'){
      typing=page
      native.showKeyboard({defaultValue:page.data.wish||'',maxLength:8,multiple:false,confirmHold:false,confirmType:'done',
        fail:()=>{typing=null;display.toast('无法打开键盘，请重试')}})
      return
    }
    if(typeof page[action]!=='function')throw Error('未绑定操作 '+action)
    return page[action](event)
  }
  function text(e) {
    if(typing&&top()===typing&&typeof e.value==='string')invoke(typing,'onWishInput',{},Array.from(e.value).slice(0,8).join(''))
  }
  native.onKeyboardInput?.(text)
  native.onKeyboardConfirm?.(e=>{text(e);typing=null;native.hideKeyboard?.({})})
  native.onKeyboardComplete?.(e=>{text(e);typing=null})
  function slider(c,x){invoke(c.page,c.hit.action,{},Math.round(clamp((x-c.hit.x)*100/c.hit.w,100)))}
  function receive(type,e) {
    const pg=top()
    if(!pg||pg._hidden)return
    const toPoint=t=>({...t,clientX:t.clientX??t.pageX??t.x,clientY:t.clientY??t.pageY??t.y})
    const touches=Array.from(e.touches||[],toPoint),changedTouches=Array.from(e.changedTouches||[],toPoint)
    const event={type,touches,changedTouches,timeStamp:e.timeStamp}
    // 同一批变动中，按下按钮的手指可能排在第二位。场景仍接收完整双指事件。
    let p=changedTouches[0]||touches[0]
    if(capture&&capture.hit.kind!=='scene'&&capture.id!==undefined){
      const owns=t=>t.identifier===capture.id
      if(changedTouches.length){
        p=changedTouches.find(owns)
        if(!p&&type!=='touchcancel')return
      }else if(type==='touchmove'){
        p=touches.find(owns)
        if(!p)return
      }else if(type==='touchend'&&touches.some(owns))return
    }
    if(!capture&&!p)return
    const x=(p?.clientX||0)/ui.unit,y=(p?.clientY||0)/ui.unit
    if(type==='touchstart'&&!capture){
      if(typing){native.hideKeyboard?.({});return}
      const hit=ui.hitAt(x,y)
      if(!hit)return
      capture={hit,page:pg,x,y,id:p.identifier,offset:hit.scroll?.offset||0,moved:false}
      if(hit.kind==='hold'){invoke(pg,hit.action,hit.data);return}
      if(hit.kind==='slider'){slider(capture,x);return}
      if(hit.kind!=='scene'){ui.pressed=hit.id;display.invalidate();return}
    }
    const c=capture
    if(!c||c.page!==pg)return
    const {hit}=c
    const end=type==='touchend'||type==='touchcancel'
    if(hit.kind==='scene'){
      if(end&&(!touches.length||type==='touchcancel'))capture=null
      if(type==='touchmove')display.metrics.move()
      const name=type==='touchstart'?'onTouchStart':type==='touchmove'?'onTouchMove':'onTouchEnd'
      pg[name]?.(event)
      return
    }
    if(type==='touchmove'){
      const dx=x-c.x,dy=y-c.y
      if(Math.hypot(dx,dy)>7){c.moved=true;ui.pressed=null}
      if(hit.kind==='slider')slider(c,x)
      if(hit.scroll&&c.moved){
        const s=hit.scroll
        pg.scroll[s.id]=clamp(c.offset-(s.vertical?dy:dx),s.max)
        display.invalidate()
      }
      return
    }
    if(!end)return
    capture=null
    ui.pressed=null
    if(hit.kind==='hold')invoke(pg,'onPourEnd')
    else if(type==='touchend'&&!c.moved&&hit.kind!=='slider')invoke(pg,hit.action,hit.data)
    display.invalidate()
  }
  native.onTouchStart(e=>receive('touchstart',e))
  native.onTouchMove(e=>receive('touchmove',e))
  native.onTouchEnd(e=>receive('touchend',e))
  native.onTouchCancel(e=>receive('touchcancel',e))
  return function cancelInput(){
    if(capture)receive('touchcancel',{touches:[],changedTouches:[]})
    capture=null
    if(typing){typing=null;native.hideKeyboard?.({})}
  }
}
