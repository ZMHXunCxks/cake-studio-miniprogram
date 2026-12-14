// 在数据库事务内读旧值、应用命令和写新值。身份由服务端验证，禁止信任请求体中的 uid。
module.exports=function makeService({transaction,read,initial,apply}){
  return async function handle(identity,event){
    const account=identity?.subject
    if(typeof account!=='string'||!account)throw Error('未登录')
    if(!event||JSON.stringify(event).length>32000)throw Error('请求无效')
    // 旧预览没有此字段。新版只用它比对当前身份，绝不据此选择数据库记录。
    if(event.expectedAccount!==undefined&&event.expectedAccount!==account)throw Error('账号已切换')
    function execute(record,save){
      const current=record||{version:0,snapshot:initial(),recent:[]}
      const reply={account,version:current.version,snapshot:current.snapshot}
      if(event.read===true)return {...reply,checksAccount:true,batchLimit:8,menuVersion:1}
      const {base,batch}=event
      if(batch!==undefined&&(event.expectedAccount!==account||!Array.isArray(batch)||!batch.length||batch.length>8))throw Error('批次无效')
      const commands=batch||[event]
      const ids=commands.map(c=>c?.id)
      if(ids.some(id=>typeof id!=='string'||!/^[a-zA-Z0-9_-]{3,100}$/.test(id))||
         new Set(ids).size!==ids.length)throw Error('操作标识无效')
      if(!Number.isSafeInteger(base)||base<0)throw Error('版本无效')
      const ack=batch?{ids}:{id:ids[0]}
      // 只确认从同一基础版本出发、编号和顺序完全一致的已提交前缀。
      const done=current.version-base
      if(done<0||done>ids.length||
         ids.slice(0,done).some((id,i)=>current.recent[done-1-i]!==id)||
         ids.slice(done).some(id=>current.recent.includes(id)))return {...reply,conflict:true}
      if(done===ids.length)return {...reply,...ack}
      let snapshot=current.snapshot
      try{
        for(const cmd of commands.slice(done))snapshot=apply(snapshot,cmd.action)
      }
      catch(error){
        if(event.expectedAccount===account&&error.message==='无效的游戏操作')return {...reply,rejected:true}
        throw error
      }
      const next={snapshot,version:base+ids.length,recent:ids.slice(done).reverse().concat(current.recent).slice(0,64)}
      save(next)
      return {account,...ack,version:next.version,snapshot}
    }
    if(event.read===true&&read)return execute(await read(account))
    return transaction(account,execute)
  }
}

