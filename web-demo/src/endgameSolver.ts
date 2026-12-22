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

// 实战先找最短胜法，逐层加深。能证明红方存在一条胜路或黑方存在一种反驳时，
// 当前分支就可以结束。相同盘面复用已证明的胜步上界和无解深度。
export function plan(g:Game,left:number,chain:boolean):Step|undefined{
  if(g.end||left<1)return
  const bounds=new Map<string,{win:number;loss:number}>()
  const key=(p:Game)=>(p.mustVary??'')+'|'+positionKey(p)
  function choices(p:Game){
    const moves=legalMoves(p)
    return p.turn==='red'&&chain?moves.filter(s=>inCheck(simulate(p,s.from,s.to)!.pieces,'black')):moves
  }
  function forced(p:Game,n:number):boolean{
    if(p.end)return p.winner==='red'&&(!chain||p.end==='checkmate')
    if(n<=0)return false
    const k=key(p)
    const known=bounds.get(k)??{win:Infinity,loss:0}
    if(n>=known.win)return true
    if(n<=known.loss)return false
    const red=p.turn==='red'
    const result=choices(p).some(s=>forced(move(p,s.from,s.to)!,red?n-1:n)===red)===red
    if(result)known.win=Math.min(known.win,n)
    else known.loss=Math.max(known.loss,n)
    bounds.set(k,known)
    return result
  }

  let options=choices(g).map(step=>({step,next:move(g,step.from,step.to)!}))
  if(g.turn==='red'){
    for(let n=1;n<=left;n++){
      const win=options.find(o=>forced(o.next,n-1))
      if(win)return win.step
    }
    return
  }
  const win=options.find(o=>o.next.winner==='black')
  if(win)return win.step
  // 黑方逐轮排除会提前落败的走法，最后一个幸存应手无需再搜。
  options.sort((a,b)=>Number(!!b.next.checked)-Number(!!a.next.checked)||a.next.pieces.length-b.next.pieces.length)
  for(let n=1;n<=left&&options.length>1;n++){
    const safe=options.filter(o=>!forced(o.next,n))
    if(!safe.length)break
    options=safe
  }
  return options[0]?.step
}
