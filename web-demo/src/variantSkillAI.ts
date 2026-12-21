// 施法有机会成本。先按实际威胁筛选目标，再让规则层结算，允许把技能留到以后。
import {afterSkill,boardOf,casts,path,type Cast,type Variant} from './variant.ts'
import {opposite} from './rules/movement.ts'
import {evaluate,loss,near,worth,win} from './variantScore.ts'
import type {Piece} from './pieces.ts'

export function bestSkill(g:Variant,level:number){
  if(g.end||g.prepared||g.action?.before||g.action?.skill)return
  const side=opposite(g.turn),board=boardOf(g.pieces)
  const own=g.pieces.filter(p=>p.side===side)
  const risks=new Map<Piece,number>()
  function risk(p:Piece){
    if(!risks.has(p))risks.set(p,loss(g,p))
    return risks.get(p)!
  }
  const choices:{a:Cast;urgency:number}[]=[]
  const view={...g}
  for(const a of casts(view)){
    const p=board[a.from]
    let urgency=0
    if(a.op==='revive')urgency=worth(g.grave.find(q=>q.id===a.id)!)*.18
    else if(p){
      if(a.op==='shield'&&!p.shield)urgency=risk(p)*.85
      if(a.op==='clean')urgency=risk(p)*.7+(p.frozen||p.muted||p.lives||p.bomb?10:0)
      if(a.op==='freeze'||a.op==='mute'){
        const threatened=own.filter(q=>!q.shield&&path(p,q.at,board,g.rules,g.ply)!==undefined)
        const threat=Math.max(0,...threatened.map(q=>risk(q)))
        urgency=threat*.84+(g.checked?8:0)+(p.bomb===1&&a.op==='freeze'?10:0)
        if(!urgency&&level<2)urgency=worth(p)*.1
      }
      if(a.op==='bomb'&&p.kind==='pawn'&&!p.bomb&&!own.some(q=>q.kind==='general'&&near(p,q))){
        const rank=side==='red'?9-Math.floor(p.at/9):Math.floor(p.at/9)
        if(rank>=5)urgency=15
      }
      if(a.op==='cupid'&&p.kind==='pawn'&&!p.lives&&board[a.to]?.kind==='rook'&&!risk(board[a.to]!))
        urgency=risk(p)+3
      if((a.op==='borrow'||a.op==='borrowRook')&&p.kind==='pawn'&&risk(p)===0&&level<2)urgency=6
    }
    if(urgency>0||g.checked&&a.op==='freeze')choices.push({a,urgency})
  }
  if(!choices.length)return
  const base=evaluate(g,side)
  let best:{cast:Cast;next:Variant;bonus:number}|undefined
  let top=0
  const cost=[3,6,9,11,12][level]??10
  for(const {a,urgency} of choices.sort((a,b)=>b.urgency-a.urgency).slice(0,level<2?3:10)){
    const next=afterSkill(view,a)
    if(!next)continue
    if(next.winner===side)return {cast:a,next,bonus:0}
    if(next.end)continue
    const value=evaluate(next,side)-base+urgency-cost
    if(value>top&&value<win){
      top=value
      // 防吃的真实收益由对手应手检验，不能在多层搜索里重复计入。
      best={cast:a,next,bonus:-cost}
    }
  }
  return best
}

export function chooseCast(g:Variant,level=3):Cast|undefined{
  return bestSkill(g,level)?.cast
}
