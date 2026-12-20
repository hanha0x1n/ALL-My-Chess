// 特殊棋局使用公开信息评估。暗子只算一次未知抽取，不试探其身份。计算在独立线程中执行。
import type {Piece} from './pieces.ts'
import {opposite} from './rules/movement.ts'
import {exposed} from './tacticalBoard.ts'
import {goalOutcome} from './variantGoals.ts'
import { actions, afterSkill,beforeChoices,casts,type Cast, previewAction, type Play, type Variant } from './variant.ts'
const values={general:0,rook:90,cannon:46,horse:44,elephant:23,advisor:21,pawn:13}
function material(g:Variant){
  let total=0
  for(const p of g.pieces){
    // 暗子按原位能力估值，避免把吃掉己方暗子当成无损走法。混排时降低估值权重。
    const cost=(values[p.kind]+(p.extra?values[p.extra]:0))*(p.covered&&g.rules.veil==='mixed'?.4:1)
    const pos=4-Math.abs(p.at%9-4)
    total+=(p.side===g.turn?1:-1)*(cost*(p.frozen?.5:p.muted?.72:p.shield?1.18:p.lives?.68:1)+pos*.6)
  }
  return total
}
export function chooseVariant(g:Variant,level:number){
  const start=performance.now()
  const base=material(g)
  const options:{action:Play;value:number;next?:Variant}[]=[]
  for(const action of actions(g)){
    const noise=Math.random()*[42,20,8,4,1][level]!
    const next=previewAction(g,action)!
    const outcome=goalOutcome(next)
    const value=outcome?(outcome.winner===g.turn?10000:outcome.winner?-10000:0):noise-material(next)-base+(next.checked?7:0)+(action.op==='merge'?5:0)
    options.push({action,value,next})
  }
  options.sort((a,b)=>b.value-a.value)
  if(level>=2){
    for(const item of options.slice(0,[0,0,5,14,32][level])){
      if(!item.next||item.value>=10000)continue
      const before=material(item.next)
      let loss=0,found=false
      for(const reply of actions(item.next)){
        found=true
        const after=previewAction(item.next,reply)!
        loss=Math.max(loss,goalOutcome(after)?.winner===item.next.turn?10000:-material(after)-before+(after.checked?5:0))
      }
      item.value+=!found?5000:-loss*.85
      if(performance.now()-start>500)break
    }
    options.sort((a,b)=>b.value-a.value)
  }
  return options[0]?.action
}

// 先用局面评分挑选着法，落子后再评估技能。只从合法目标中挑选，效果不佳可跳过。
export function chooseBefore(g:Variant):Cast|undefined{
  // 优先给不在交火中的兵卒借步，不把原本能吃子的主力锁住。
  for(const a of beforeChoices(g)){
    const p=g.pieces.find(q=>q.at===a.from)
    if(p?.kind==='pawn'&&!p.frozen&&!exposed(g,p))return a
  }
}

export function chooseCast(g:Variant):Cast|undefined{
  const choices:{a:Cast;score:number}[]=[]
  const side=opposite(g.turn)
  const own=g.pieces.filter(p=>p.side===side)
  const worth=(p:Piece)=>values[p.kind]+(p.extra?values[p.extra]:0)
  for(const a of casts(g)){
    const p=g.pieces.find(q=>q.at===a.from)
    let score=0
    if(a.op==='revive')score=worth(g.grave.find(q=>q.id===a.id)!)*1.2
    else if(p){
      if(a.op==='freeze'||a.op==='mute')score=worth(p)*(a.op==='freeze'?.74:.51)
      if(a.op==='clean'&&(p.muted||p.frozen||p.lives||p.bomb))score=worth(p)+24
      if(a.op==='shield')score=worth(p)*.32+(exposed(g,p)?45:0)
      if(a.op==='borrow'||a.op==='borrowRook')score=p.kind==='pawn'?19:11
      if(a.op==='bomb'&&p.kind==='pawn'&&!own.some(q=>q.kind==='general'&&Math.abs(q.at-p.at)<20))score=14
      if(a.op==='cupid'&&p.kind==='pawn'&&own.some(q=>q.at===a.to&&q.kind==='rook'))score=10
    }
    if(score>0)choices.push({a,score})
  }
  return choices.sort((a,b)=>b.score-a.score).find(({a})=>afterSkill(g,a))?.a
}
