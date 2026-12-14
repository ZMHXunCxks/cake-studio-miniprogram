const cloud=require('wx-server-sdk')
const crypto=require('crypto')
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV})
const db=cloud.database()
async function getRecord(ref){
  try{return (await ref.get()).data}
  catch(e){
    if(!/document with _id [a-f0-9]{32} does not exist/.test(String(e.message||e.errMsg)))throw e
    return null
  }
}
const handler=require('./service')({...require('./rules'),
 read:account=>getRecord(db.collection('cake_save_test').doc(account)),
 async transaction(account,operation){
  return db.runTransaction(async tx=>{
   const ref=tx.collection('cake_save_test').doc(account)
   const record=await getRecord(ref)
   let next
   const reply=operation(record,value=>{next=value})
   if(next)await ref.set({data:next})
   return reply
  })
 }
})
exports.main=async event=>{
 const {APPID,OPENID}=cloud.getWXContext()
 if(!OPENID||!process.env.CAKE_APP_ID||APPID!==process.env.CAKE_APP_ID)throw Error('Invalid identity')
 const subject=crypto.createHash('sha256').update(APPID+':test-v1:'+OPENID).digest('hex').slice(0,32)
 return handler({subject},event)
}
