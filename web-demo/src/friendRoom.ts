// 管理临时席位和网络重连。浏览器每个标签页单独存放，APK 使用本机持久存储。
// 客户端只提交操作，绝不预先把试走写进正式棋谱。
import { onUnmounted, ref, shallowRef } from 'vue'
import {account,ticketKey,managedKey,serverUrl} from './platform'
import { Capacitor } from '@capacitor/core'
import { variantVersion, type Action, type RoomOptions, type RoomView, type Ticket } from './roomProtocol'
export const native = Capacitor.isNativePlatform()

interface ResponseData { ticket?:Ticket; view?:RoomView; left?:boolean; service?:string; version?:number; roomOptions?:boolean; error?:string }

export function useFriendRoom(managed=false){
  const key=managed?managedKey:ticketKey
  const storage=native?localStorage:sessionStorage
  const view=shallowRef<RoomView>()
  const saved=ref<Ticket>()
  // 普通房间与登录独立。重连沿用原席位签发地址，排位和邀请始终跟随登录会话。
  const lastServer=storage.getItem(key+'.server')
  const roomServer=managed?account?.origin:serverUrl
  const address=ref(native?(roomServer||lastServer||''):'')
  const error=ref('')
  const busy=ref(false)
  const connected=ref(false)
  const service=ref('')
  const skew=ref(0)
  let generation=0
  let poll:AbortController|undefined
  let retry:number
  let serial=0
  try { saved.value=JSON.parse(storage.getItem(key)??'null')??undefined } catch { storage.removeItem(key) }

  if(native&&saved.value&&!managed&&lastServer)address.value=lastServer

  function stop(){
    generation++
    poll?.abort()
    clearTimeout(retry)
    connected.value=false
    view.value=undefined
  }
  function forget(){
    stop()
    storage.removeItem(key)
    if(native&&roomServer)address.value=roomServer
    saved.value=undefined
  }
  function base(){
    if (!native) return ''
    if(!address.value.trim())throw Error('房间服务暂未连接')
    const url=new URL(address.value.trim())
    if (url.protocol!=='https:' || url.username || url.password) throw Error('请使用 HTTPS 地址')
    return url.origin
  }
  async function request(path:string,body?:object,controller=new AbortController()){
    const timeout=window.setTimeout(()=>controller.abort(),14000)
    try {
      const result=await fetch(base()+'/api/room/'+path,{
        signal:controller.signal,cache:'no-store',redirect:'error',
        ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,session:managed&&account&&base()===account.origin?account.token:undefined})}:{}),
      })
      const data:ResponseData=await result.json()
      if (result.status===410) forget()
      if (!result.ok || data.error) throw Error(data.error||'请求失败')
      return data
    } finally { clearTimeout(timeout) }
  }
  function explain(e:unknown){
    return e instanceof Error && e.name==='Error'?e.message:'无法连接房间服务，请检查网络和服务地址'
  }
  async function probe(){
    service.value='正在连接'
    try {
      if ((await request('status')).service!=='xiangqi') throw Error()
      service.value='服务在线'
    } catch { service.value='服务未连接' }
  }
  function apply(next:RoomView){
    if (view.value && (view.value.seq>next.seq || (view.value.seq===next.seq && view.value.now>next.now))) return
    skew.value=next.now-Date.now()
    connected.value=true
    view.value=next
  }
  async function watchRoom(run:number){
    const ticket=saved.value
    if (run!==generation || !ticket) return
    poll=new AbortController()
    try {
      // 连接恢复时立即要一份快照，避免等待长轮询的 8 秒超时。
      const data=await request('watch',{...ticket,seq:connected.value?view.value?.seq:undefined},poll)
      if (run!==generation) return
      if (!data.view) throw Error()
      if (!connected.value) error.value=''
      apply(data.view)
    } catch (e) {
      if (run!==generation) { if (!saved.value) error.value=explain(e); return }
      connected.value=false
      if (!view.value) error.value='正在尝试重连，请检查网络和房间服务'
    }
    if (run===generation) retry=window.setTimeout(()=>watchRoom(run),connected.value?30:1500)
  }
  function reconnect(){
    if (!saved.value) return
    clearTimeout(retry)
    poll?.abort()
    connected.value=false
    error.value=''
    void watchRoom(++generation)
  }
  async function enter(type:'create'|'join',code:string,password:string,config?:RoomOptions){
    if (busy.value || saved.value) return
    busy.value=true
    error.value=''
    try {
      // 旧服务会忽略玩法字段，创建前先确认支持，防止误开成普通棋局。
      if(config){
        const status=await request('status')
        if((config.setup||config.untimed) && status.version!==variantVersion)throw Error('当前服务不支持特殊玩法，请使用新版房间服务')
        if(!config.setup && !status.roomOptions)throw Error('请使用 v9.10 房间服务，以保留开局和时限')
      }
      const data=await request(type,{code,password,...config,variantVersion})
      if (!data.ticket || !data.view) throw Error('未收到席位，请检查服务地址')
      storage.setItem(key+'.server',base())
      storage.setItem(key,JSON.stringify(data.ticket))
      saved.value=data.ticket
      apply(data.view)
      void watchRoom(++generation)
    } catch (e) { error.value=explain(e) }
    finally { busy.value=false }
  }
  async function act(action:Action){
    if (busy.value || !view.value || !connected.value) return
    busy.value=true
    error.value=''
    const id=Date.now()+'-'+(++serial)
    try {
      const data=await request('act',{...saved.value,id,rev:view.value.rev,action})
      if (data.left) forget()
      else if (data.view) apply(data.view)
      return true
    } catch (e) { error.value=explain(e); return false }
    finally { busy.value=false }
  }
  onUnmounted(stop)
  return {view,saved,address,error,busy,connected,service,skew,probe,enter,act,reconnect,forget}
}
