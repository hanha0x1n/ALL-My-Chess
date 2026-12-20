// 变体人机与支招共用 Worker。换边、改选、离局时中止旧请求，超时采用合法行动。
import {actions,previewAction,type Play,type Variant} from './variant'

export function searchVariant(game:Variant,level:number,signal:AbortSignal){
  return new Promise<Play|undefined>(resolve=>{
    if(signal.aborted)return resolve(undefined)
    let worker:Worker|undefined,done=false,latest:Play|undefined
    const fallback=setTimeout(()=>finish(),3000)
    function abort(){finish()}
    function finish(play=latest){
      if(done)return
      done=true
      clearTimeout(fallback)
      signal.removeEventListener('abort',abort)
      worker?.terminate()
      // Worker 只见公开棋盘。混排落点仍需本机复核，不能因暗子归属导致送将或卡住。
      const legal=play&&previewAction(game,play)
      resolve(signal.aborted?undefined:legal?play:actions(game).next().value)
    }
    signal.addEventListener('abort',abort,{once:true})
    try{
      worker=new Worker(new URL('./variant.worker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>{
        latest=data.action??latest
        if(data.done)finish()
      }
      worker.onerror=()=>finish()
      worker.postMessage(JSON.parse(JSON.stringify({game,level})))
    }catch{finish()}
  })
}
