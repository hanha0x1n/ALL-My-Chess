// 普通模式复盘、正式人机与支招共用一个搜索入口。网页复用已加载的 Worker，Android 复用原生进程。
// 每个请求都有独立取消信号。引擎只推荐，是否允许落子由项目棋规决定。
import { Capacitor, registerPlugin } from '@capacitor/core'
import { legalMoves, type Game } from './game'
import { toFen, fromUci } from './positionCode'
import {parseAnalysis} from './review'
import type { Step } from './rules/movement'

const native=registerPlugin<{
  search(input:{fen:string;depth:number;request:number}):Promise<{move:string;info?:string}>
  cancel(input:{request:number}):Promise<void>
}>('Pikafish')
const depths=[2,5,9,14,20]
let request=0
let worker:Worker|undefined
let ready=false
let caching=false
function offline(){
  if(caching || !import.meta.env.PROD || Capacitor.isNativePlatform() || !('serviceWorker' in navigator)) return
  caching=true
  void navigator.serviceWorker.register('/sw.js').catch(()=>{caching=false})
}
const aborted=()=>new DOMException('已取消','AbortError')
export function releaseEngine(){
  worker?.terminate()
  worker=undefined
  ready=false
}

function search(fen:string,depth:number,signal:AbortSignal){
  return new Promise<{move:string;info:string}>((resolve,reject)=>{
    let info=''
    const id=++request
    const android=Capacitor.isNativePlatform()
    let done=false
    const cancel=()=>finish(undefined,aborted())
    const timer=window.setTimeout(()=>finish(undefined,Error('引擎超时')),9000)
    function finish(text?:string,error?:Error){
      if(done) return
      done=true
      signal.removeEventListener('abort',cancel)
      clearTimeout(timer)
      if(error){
        if(android) void native.cancel({request:id}).catch(()=>{})
        else releaseEngine()
        reject(error)
      } else resolve({move:text!,info})
    }
    signal.addEventListener('abort',cancel,{once:true})
    if(signal.aborted) return cancel()
    if(android){
      native.search({fen,depth,request:id}).then(r=>{info=r.info??'';finish(r.move)}, e=>finish(undefined,e))
      return
    }
    try {
      if(!window.crossOriginIsolated) throw Error('当前页面不支持共享内存')
      const port=worker??=new Worker('/engine/worker.js')
      const send=(cmd:string)=>port.postMessage(cmd)
      const run=()=>{
        send('position fen '+fen)
        send('go depth '+depth+' movetime 2000')
      }
      port.onerror=()=>finish(undefined,Error('网页引擎加载失败'))
      port.onmessage=({data})=>{
        if(done||port!==worker) return
        if(data.error) return finish(undefined,Error(data.error))
        if(data.initialized) send('uci')
        const line=String(data.line??'').trim()
        if(line==='uciok'){send('ucinewgame');send('isready')}
        if(line==='readyok'){ready=true;run()}
        if(line.startsWith('info depth ')&&line.includes(' score ')&&line.includes(' pv ')&&!/bound /.test(line)) info=line
        if(line.startsWith('bestmove ')) finish(line.split(/\s+/)[1])
      }
      if(ready) run()
    }catch(e){finish(undefined,e as Error)}
  })
}

// 复盘只使用真实的皮卡鱼评分。无法取得时交给页面重试，不使用支招的轻量保底。
export async function analysePosition(game:Game,signal:AbortSignal){
  const {move,info}=await search(toFen(game),14,signal)
  if(signal.aborted) throw aborted()
  const result=parseAnalysis(game,move,info)
  offline()
  return result
}

function light(game:Game,signal:AbortSignal){
  return new Promise<Step|undefined>((resolve,reject)=>{
    const fallback=new Worker(new URL('./advice.worker.ts',import.meta.url),{type:'module'})
    function cancel(){close();reject(aborted())}
    function close(){
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      fallback.terminate()
    }
    const timer=window.setTimeout(()=>{close();resolve(undefined)},3000)
    signal.addEventListener('abort',cancel,{once:true})
    fallback.onmessage=({data})=>{close();resolve(data)}
    fallback.onerror=()=>{close();resolve(undefined)}
    fallback.postMessage(JSON.parse(JSON.stringify(game)))
  })
}

export async function think(game:Game,level:number,signal:AbortSignal){
  const legal=legalMoves(game)
  if(!legal.length) throw Error('没有合法走法')
  const valid=(step?:Step)=>legal.find(m=>m.from===step?.from&&m.to===step.to)
  try{
    const result=await search(toFen(game),depths[level]!,signal)
    if(signal.aborted) throw aborted()
    const step=valid(fromUci(result.move))
    if(step){offline();return {step,source:'皮卡鱼'}}
  }catch(e){
    if(signal.aborted) throw aborted()
    console.warn('皮卡鱼本轮不可用，切换轻量搜索',e)
  }
  const fallback=await light(game,signal).catch(()=>undefined)
  if(signal.aborted) throw aborted()
  return {step:valid(fallback)??legal[0]!,source:valid(fallback)?'轻量搜索':'合法着法保底'}
}
