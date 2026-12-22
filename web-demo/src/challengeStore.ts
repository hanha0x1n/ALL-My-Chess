// 沿用 v13.1 的本机键。账号进度单独同步，不上传游客存档或把别的账号合进来。
import {computed,ref,shallowRef} from 'vue'
import {account,api,localKey} from './platform'
import {mergeProgress,validProgress,type Progress} from './endgameProgress'

const guestKey='xiangqi.endgames.v1'
const key=localKey(guestKey)
export const storageError=ref(false)
function read(k=key):Progress{
  try{return mergeProgress(JSON.parse(localStorage.getItem(k)??'{}'))}
  catch{if(k===key)storageError.value=true;return {}}
}
export const progress=shallowRef(read())
const guest=shallowRef(account?read(guestKey):{})
const more=(src:Progress,base:Progress)=>Object.entries(src).some(([id,p])=>
  !base[id]||p.won&&!base[id].won||p.fails>base[id].fails)
export const canImport=computed(()=>!!account&&more(guest.value,progress.value))
export const syncState=ref(account?'等待同步':'仅保存在本机')
function save(data:Progress){
  const local=read()
  progress.value=mergeProgress(local,progress.value,data)
  try{
    // 仅在有增量时写盘。若旧档损坏或包含本版无法识别的关卡，保留原文供恢复。
    if(!more(progress.value,local))return
    const raw=localStorage.getItem(key)
    if(raw){
      let valid=false
      try{valid=validProgress(JSON.parse(raw))}catch{/* 保留无法解析的原件 */}
      if(!valid&&!localStorage.getItem(key+'.backup'))localStorage.setItem(key+'.backup',raw)
    }
    localStorage.setItem(key,JSON.stringify(progress.value))
    storageError.value=false
  }catch{storageError.value=true}
}

// 写入期间仍可闯关。回包必须与最新进度合并，再补交请求发出后新增的结果。
let running=false
export async function syncProgress(){
  if(!account||running)return
  running=true
  syncState.value='同步中…'
  try{
    do{
      const reply=await api<{progress:Progress}>('endgames',{progress:progress.value})
      if(!validProgress(reply.progress))throw Error('服务尚不支持闯关同步')
      save(reply.progress)
      if(!more(progress.value,reply.progress))break
    }while(true)
    syncState.value='已同步'
  }catch{
    syncState.value='未同步，联网后重试'
  }finally{running=false}
}
export function recordProgress(id:string,won:boolean){
  const current=mergeProgress(read(),progress.value)[id]
  save({[id]:{won,fails:(current?.fails??0)+(won?0:1)}})
  void syncProgress()
}
export function importGuest(){
  if(!account||!canImport.value||!window.confirm('将本机游客的通关和失败记录合入账号 '+account.profile.login+'？游客记录会保留。'))return
  save(guest.value)
  void syncProgress()
}
export function onProgressChange(event:StorageEvent){
  if(event.key===guestKey&&account)guest.value=read(guestKey)
  if(event.key===key&&event.newValue){
    const stored=read()
    if(more(stored,progress.value))save(stored)
  }
}
