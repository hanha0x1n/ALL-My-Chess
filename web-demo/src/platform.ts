// 每个账号独立的本机资料和待同步队列。未登录沿用旧键，游客内容不自动上传。
import {Capacitor} from '@capacitor/core'
import type {Archive,Hub,Profile,ScoreSheet,SyncItem} from './platformTypes'
import {settingsKey,readSettings} from './localMatch'
import {draftKey} from './positionCode'

export const mobile=Capacitor.isNativePlatform()
// 网页走同源，APK 在构建时指定账号服务。房间地址和旧的手填网址不能接收账号密码。
export const serverUrl:string=mobile?(import.meta.env.VITE_SERVER_URL??'').trim():''
const slot='xiangqi.hub.v11'
const device=()=>mobile?localStorage:sessionStorage
type Login={profile:Profile;token:string;origin:string}
function session():Login|undefined{
  try{
    const saved=JSON.parse(device().getItem(slot)??'null') as Login|null
    if(!saved)return
    // 切换运营服务时不转交原会话。未预设新地址的旧包仍可沿用已登录的会话。
    if(saved.origin!==endpoint(serverUrl||saved.origin))return
    return saved
  }catch{return}
}
// 同一次页面加载固定使用同一身份，换号后重新载入。
export const account=session()
export const localKey=(key:string)=>account?key+'.'+account.profile.id:key
export const ticketKey=localKey('xiangqi.friend.v5')
export const managedKey=localKey('xiangqi.seat.v11')
export function signIn(h:Pick<Hub,'profile'|'token'>){
  const origin=endpoint(account?.origin??serverUrl)
  if(!h.token)throw Error('登录失败')
  device().setItem(slot,JSON.stringify({profile:h.profile,token:h.token,origin}))
}
export function clearLogin(){
  device().removeItem(managedKey)
  device().removeItem(slot)
}
export function endpoint(raw:string){
  if(!mobile)return ''
  if(!raw)throw Error('账号服务暂未开放，可先以游客身份进入')
  let url:URL
  try{url=new URL(raw.trim())}catch{throw Error('账号服务暂不可用，请稍后再试')}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('账号服务暂不可用，请稍后再试')
  return url.origin
}
export async function api<T>(op:string,body:object={}):Promise<T>{
  // 已登录的请求只发往签发凭证的服务。
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),10000)
  try{
    const res=await fetch(endpoint(account?.origin??serverUrl)+'/api/room/platform',{method:'POST',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,op,token:account?.token}),signal:controller.signal})
    const data=await res.json()
    if(account&&data.error==='登录已过期，请重新登录'){
      clearLogin()
      location.reload()
    }
    if(!res.ok||data.error)throw Error(data.error??'请检查服务版本')
    if(data.profile&&!data.profile.ladder)throw Error('请连接 v11.12 或更新的排位服务')
    return data
  }catch(e){
    if(e instanceof TypeError||e instanceof DOMException||e instanceof SyntaxError)throw Error(account?'未连接服务，已保存的本机资料仍可查看':'暂时无法连接账号服务，请检查网络或先以游客身份进入')
    throw e
  }finally{clearTimeout(timer)}
}

const prefix=localKey('xiangqi.library')+'.'
const fields:Record<string,string>={prefs:settingsKey,position:draftKey,variantPosition:draftKey+'.variant',creation:'xiangqi.creation.rules'}
export type Entry=SyncItem & {dirty?:boolean;conflict?:SyncItem}
export function entries(){
  const items:Entry[]=[]
  for(const key of Object.keys(localStorage))if(key.startsWith(prefix)){
    try{const item=JSON.parse(localStorage.getItem(key)!)
      if(item?.key&&prefix+item.key===key)items.push(item)
    }catch{/* 单条损坏不影响其它棋谱 */}
  }
  return items
}
const save=(item:Entry)=>localStorage.setItem(prefix+item.key,JSON.stringify(item))
export function changeItem(key:string,value:unknown){
  const previous=JSON.parse(localStorage.getItem(prefix+key)??'null') as Entry|null
  if(previous&&same(previous.value,value))return
  save({key,value,rev:previous?.rev??0,dirty:!!account,conflict:previous?.conflict})
}
function same(a:unknown,b:unknown){return JSON.stringify(a)===JSON.stringify(b)}
export function archiveGame(record:ScoreSheet,opponent:string,id:string=crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')){
  const item:Archive={id,played:Date.now(),opponent,ranked:false,record}
  const key='record.'+id
  if(!localStorage.getItem(prefix+key))changeItem(key,item)
}
export function rememberResult(){
  const seen=new WeakSet<object>()
  return (game:object,record:ScoreSheet,title:string)=>{
    if(seen.has(game))return
    archiveGame(record,title)
    seen.add(game)
  }
}
function accept(item:SyncItem){
  const {key,value,rev}=item
  if(Object.hasOwn(fields,key)){
    const raw=key==='prefs'?JSON.stringify(readSettings(JSON.stringify(value))):key==='creation'?JSON.stringify(value):String(value)
    localStorage.setItem(localKey(fields[key]!),raw)
  }
  save({key,value,rev})
}
export function resolveConflict(item:Entry,local:boolean){
  const remote=item.conflict!
  if(local)save({key:item.key,value:item.value,dirty:true,rev:remote.rev})
  else accept(remote)
}
// 同一值重试不增加修订号。写入期间如本机又有修改，下一次仍会发送。
export async function sync(){
  if(!account)return
  const data=await api<{items:SyncItem[];games:Archive[]}>('library')
  for(const game of data.games)save({key:'match.'+game.id,value:game,rev:1})
  const current=new Map(entries().map(item=>[item.key,item]))
  for(const incoming of data.items){
    const local=current.get(incoming.key)
    if(!local||!local.dirty||same(local.value,incoming.value)){
      if(!local||local.rev<=incoming.rev)accept(incoming)
    }else if(local.rev<incoming.rev)save({...local,conflict:incoming})
  }
  for(const item of entries()){
    if(!item.dirty||item.conflict)continue
    const {key,rev,value}=item
    const reply=await api<{rev?:number;conflict?:SyncItem}>('put',{item:{key,rev,value}})
    const latest=JSON.parse(localStorage.getItem(prefix+key)!) as Entry
    if(reply.conflict)save({...latest,conflict:reply.conflict})
    else if(reply.rev&&latest.rev<=reply.rev)save({key,value:latest.value,rev:reply.rev,dirty:!same(latest.value,value)})
  }
}
