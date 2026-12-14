// 只接受登录服务已确认的账户标识。独立缓存不接触原来的两个本地存档键。
module.exports=function session({account,read,write,request,device,batchLimit=1}){
  if(!account||!device)throw Error('缺少已验证账户或设备标识')
  const key='cloud-v1/'+encodeURIComponent(account)
  const copy=x=>JSON.parse(JSON.stringify(x))
  let state=read(key),pending
  const commit=next=>{write(key,copy(next));state=next}
  function append(action,snapshot){
    if(!state||state.conflict)throw Error('请先完成同步或处理冲突')
    const queue=state.queue.slice()
    let serial=state.serial
    for(const command of Array.isArray(action)?action:[action]){
      const item={id:device+'-'+(++serial),action:copy(command)}
      // 已发送但未获确认的批次禁止改写。
      if(command.kind==='checkpoint'&&queue.length>(state.sent||1)&&queue[queue.length-1].action.kind==='checkpoint')queue.pop()
      queue.push(item)
    }
    commit({...state,serial,queue,local:snapshot?copy(snapshot):state.local})
  }
  async function run(){
    if(state?.conflict)return 'conflict'
    do{
      const first=state?.queue[0]
      const batch=first?state.queue.slice(0,Math.min(8,batchLimit)):[]
      while(batch.length>1&&JSON.stringify(batch).length>31000)batch.pop()
      // 在发出前持久化保护范围，断网、重进或追加操作都不能覆盖已发出的工序。
      if(batch.length>1&&batch.length>(state.sent||0))commit({...state,sent:batch.length})
      const reply=await request(batch.length>1?{base:state.version,batch}:first?{base:state.version,...first}:{read:true})
      if(reply.account!==account)throw Error('账号已切换')
      if(reply.rejected)throw Error('无效的游戏操作')
      if(!Number.isSafeInteger(reply.version)||reply.version<0||!reply.snapshot)throw Error('同步响应无效')
      if(reply.conflict||(!first&&state?.queue.length&&reply.version!==state.version)){
        commit({...state,conflict:reply})
        return 'conflict'
      }
      const confirmed=batch.length>1?Array.isArray(reply.ids)&&reply.ids.length===batch.length&&
        batch.every((item,i)=>item.id===reply.ids[i]):reply.id===first?.id
      if(first&&(!confirmed||reply.version!==state.version+batch.length))throw Error('未确认本次写入')
      if(state&&reply.version<state.version)throw Error('云端返回旧版本')
      const queue=first?state.queue.slice(batch.length):state?.queue||[]
      commit({version:reply.version,snapshot:reply.snapshot,queue,local:queue.length?state?.local:null,
        sent:Math.max(0,(state?.sent||0)-batch.length),serial:state?.serial||0})
    }while(state.queue.length)
    return 'synced'
  }
  function sync(){
    if(!pending)pending=run().finally(()=>{pending=null})
    return pending
  }
  function useRemote(){
    if(!state?.conflict)return
    const remote=state.conflict
    write(key+'/backup/'+state.serial,copy(state))
    commit({version:remote.version,snapshot:remote.snapshot,serial:state.serial,queue:[]})
  }
  return {append,sync,useRemote,status:()=>state?copy(state):null}
}

