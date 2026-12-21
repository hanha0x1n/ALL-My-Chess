// 变体人机与支招共用 Worker。换边、改选、离局时中止旧请求，超时采用合法行动。
import {beforeSkill,legalSuggestion,type Cast,type Play,type Variant} from './variant'

export function searchVariant(game:Variant,level:number,signal:AbortSignal,plan=false){
  return new Promise<Play|undefined>(resolve=>{
    if(signal.aborted)return resolve(undefined)
    let worker:Worker|undefined,done=false,latest:Play|undefined
    const fallback=setTimeout(()=>finish(),3000)
    function abort(){finish()}
    function finish(play=latest,pre?:Cast){
      if(done)return
      done=true
      clearTimeout(fallback)
      signal.removeEventListener('abort',abort)
      worker?.terminate()
      // Worker 只见公开棋盘。混排落点仍需本机复核，不能因暗子归属导致送将或卡住。
      if(signal.aborted)return resolve(undefined)
      const prepared=plan&&pre?beforeSkill(game,pre):undefined
      const move=legalSuggestion(prepared??game,play)
      if(prepared&&move===play&&move)return resolve({...move,before:pre})
      resolve(prepared?legalSuggestion(game):move)
    }
    signal.addEventListener('abort',abort,{once:true})
    try{
      worker=new Worker(new URL('./variant.worker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{
        latest=data.action??latest
        if(data.done)finish(latest,data.before)
      }
      worker.onerror=()=>finish()
      worker.postMessage(JSON.parse(JSON.stringify({game,level,plan})))
    }catch{finish()}
  })
}
