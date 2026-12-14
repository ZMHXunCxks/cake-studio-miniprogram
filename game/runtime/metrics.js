// 当前场景最多保留 900 个帧间隔，滑动另计。无网络、无账号信息，不写存档。
module.exports=function metrics(start){
  const samples=new Uint32Array(900)
  let count=0,previous=0,entered=0,home=0,kitchen=0,presses=0,pressTime=0
  let movement=0,moveMax=0,moveCount=0,moveSlow=0,earlyMax=0,earlySlow=0,stages={}
  return {
    entry(){
      previous=count=kitchen=presses=movement=moveMax=moveCount=moveSlow=earlyMax=earlySlow=0
      entered=Date.now()
      stages={}
    },
    mark(name){stages[name]=Date.now()-entered},
    move(){movement=Date.now()},
    pause(){previous=movement=0},
    frame(pg){
      const now=Date.now()
      if(pg.name==='home'&&!home)home=now-start
      if(!pg.data.ready||pg.name!=='kitchen')return
      if(!kitchen)kitchen=now-entered
      const dt=now-previous
      if(previous&&dt>0){
        samples[count++%samples.length]=dt
        if(previous-entered-kitchen<5000){
          earlyMax=Math.max(earlyMax,dt)
          if(dt>50)earlySlow++
        }
        if(movement>=previous||now-movement<110){
          moveCount++
          moveMax=Math.max(moveMax,dt)
          if(dt>50)moveSlow++
        }
      }
      previous=now
    },
    tap(){
      const now=Date.now()
      if(now-pressTime>700)presses=0
      pressTime=now
      if(++presses<5)return
      presses=0
      const sorted=Array.from(samples.subarray(0,Math.min(samples.length,count))).sort((a,b)=>a-b)
      const n=sorted.length
      return [
        '脚本至首页 '+home+' ms   ·   厨房首帧 '+kitchen+' ms',
        '累计耗时  模型 '+(stages.model||0)+'  材质 '+(stages.material||0)+'  场景 '+(stages.scene||0)+' ms',
        '最近 '+n+' 个间隔   ·   '+(n?Math.round(10000*n/sorted.reduce((a,b)=>a+b,0))/10:0)+' 帧/秒',
        '95% ≤ '+(sorted[Math.ceil(n*.95)-1]||0)+' ms   最慢 '+(sorted[n-1]||0)+' ms   超 50 ms '+sorted.filter(i=>i>50).length+' 次',
        '前 5 秒最慢 '+earlyMax+' ms   超 50 ms '+earlySlow+' 次',
        '滑动 '+moveCount+' 帧   最慢 '+moveMax+' ms   超 50 ms '+moveSlow+' 次'
      ]
    }
  }
}
