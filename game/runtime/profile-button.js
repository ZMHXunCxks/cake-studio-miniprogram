// 微信原生用户信息按钮。仅传递显示昵称，不把资料用作账号凭据。
module.exports=function profileButton(wx,onConsent,onError){
 let button,rect,hidden=false,disposed=false
 function clear(){
   const old=button
   button=null;rect=null
   if(old){old.hide();old.destroy()}
 }
 function mount(area,cloud=false){
   if(disposed||hidden||!area||!wx.createUserInfoButton){clear();return false}
   const next=JSON.stringify(area)
   if(button&&rect===next)return true
   clear()
   try{
     const node=wx.createUserInfoButton({type:'text',text:cloud?'授权微信昵称，使用云存档':'微信授权昵称并进入',lang:'zh_CN',
       style:{...area,lineHeight:area.height,textAlign:'center',fontSize:Math.round(area.height*.31),
         borderRadius:Math.floor(area.height/2),backgroundColor:'#186956',color:'#ffffff'}})
     button=node;rect=next
     node.onTap(res=>{
       if(node!==button||disposed||hidden)return
       if(!res?.userInfo){
         const err=res?.errMsg||''
         onError(/announce your privacy/i.test(err)?'店铺尚未配置隐私指引，可跳过':/privacy|隐私/i.test(err)?'请先阅读微信隐私指引':/deny|cancel|拒绝/i.test(err)?'已取消授权，可跳过继续':'未取得资料，可跳过继续')
         return
       }
       const name=Array.from(String(res.userInfo.nickName||'')).slice(0,10).join('')
       clear()
       return onConsent(name)
     })
     node.show()
     return true
   }catch(e){clear();return false}
 }
 return {mount,clear,hide(){hidden=true;clear()},resume(){hidden=false},dispose(){disposed=true;clear()}}
}
