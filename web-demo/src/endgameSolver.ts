// 限步逆推。以红方出手计数，红选最快胜，黑选能脱险或拖得最久的合法应手。
// 用棋规生成真实局面，关卡、提示和离线验题共用，不读历史对局或玩家数据。
import {move,legalMoves,type Game} from './game.ts'
import type {Step} from './rules/movement.ts'
import {inCheck,simulate} from './rules/movement.ts'
import {positionKey} from './rules/adjudication.ts'

export type Plan={step:Step;distance:number}
export function solver(chain:boolean){
  const cache=new Map<string,Plan[]>()
  // 无解用空列表表示。黑方所有应手都导致红胜，才能记为红方必胜。
  function solve(g:Game,left:number,all=false):Plan[]{
    if(g.end||left<1)return []
    const red=g.turn==='red'
    const key=left+'|'+(g.mustVary??'')+'|'+positionKey(g)
    const cached=cache.get(key)
    if(!all&&cached)return cached
    const plans:Plan[]=[]
    for(const step of legalMoves(g)){
      if(red&&chain&&!inCheck(simulate(g,step.from,step.to)!.pieces,'black'))continue
      const n=move(g,step.from,step.to)!
      let d=0
      if(n.end){
        if(n.winner!=='red'||chain&&n.end!=='checkmate'){
          if(red)continue
          return remember(key,[])
        }
      }else{
        if(red&&left===1)continue
        const line=solve(n,left-(red?1:0))
        if(!line.length){
          if(red)continue
          return remember(key,[])
        }
        d=line[0]!.distance
      }
      plans.push({step,distance:d+(red?1:0)})
      if(red&&!all&&d===0)break
    }
    plans.sort((a,b)=>red?a.distance-b.distance:b.distance-a.distance)
    return remember(key,plans)
  }
  function remember(key:string,plans:Plan[]){cache.set(key,plans);return plans}
  return solve
}

// 正解时黑方坚持最久。走错时优先立即取胜，其次找能破解限步胜法的应手。
export function plan(g:Game,left:number,chain:boolean):Step|undefined{
  const solve=solver(chain)
  if(g.turn==='red')return solve(g,left)[0]?.step
  const moves=legalMoves(g).map(step=>({step,next:move(g,step.from,step.to)!}))
  const win=moves.find(m=>m.next.winner==='black')
  if(win)return win.step
  const forced=solve(g,left)[0]
  if(forced)return forced.step
  return moves.sort((a,b)=>Number(!!b.next.checked)-Number(!!a.next.checked)||
    a.next.pieces.length-b.next.pieces.length).find(m=>!solve(m.next,left).length)?.step
}
