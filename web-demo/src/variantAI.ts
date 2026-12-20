// 特殊人机与支招只比较公开局面。搜索预算按档位分配，完整检查过的应手优先。
import type {Piece,Side} from './pieces.ts'
import {opposite} from './rules/movement.ts'
import {exposed} from './tacticalBoard.ts'
import {goalOutcome,progress} from './variantGoals.ts'
import { legalSuggestion,candidates, actions, afterSkill,beforeChoices,casts,type Cast, type Play, type Variant } from './variant.ts'
const values={general:0,rook:90,cannon:46,horse:44,elephant:23,advisor:21,pawn:13}
const win=100000
export const budgets=[50,90,180,350,580]
const worth=(p:Piece)=>values[p.kind]+(p.extra?values[p.extra]:0)
const near=(a:Piece,b:Piece)=>Math.max(Math.abs(a.at%9-b.at%9),Math.abs(Math.floor(a.at/9)-Math.floor(b.at/9)))<=1

// 纯揭棋根据剩余公开身份池估计归属。不会读取实战暗子分配，也不把暗车当成必得的车。
export function evaluate(g:Variant,side:Side){
  const outcome=goalOutcome(g)
  if(outcome)return outcome.winner?(outcome.winner===side?win:-win):0
  const other=opposite(side)
  const weights={normal:0,twelve:18,army:38,checks:12}
  let score=(progress(g,side)-progress(g,other))*weights[g.rules.goal]
  if(g.checked)score+=g.turn===side?-8:8
  const mixed=g.rules.veil==='mixed'
  const pool=g.pool.reduce((n,p)=>n+(p.side===side?1:-1)*worth(p),0)/Math.max(1,g.pool.length)
  for(const p of g.pieces){
    const sign=p.side===side?1:-1
    const pos=4-Math.abs(p.at%9-4)
    if(p.covered&&mixed){score+=pool+sign*(pos+2);continue}
    let cost=worth(p)
    if(p.covered)cost=cost*.35+28
    if(p.frozen)cost*=1-.12*Math.min(4,p.frozen)
    if(p.muted)cost*=.78
    if(p.lives)cost*=.6
    if(p.shield)cost*=1.18
    if(p.extra)cost*=.94
    if(p.loan)cost+=3
    score+=sign*(cost+pos*.6)
    if(p.bomb){
      for(const q of g.pieces)if(near(p,q))
        score-=(q.side===side?1:-1)*(q.kind==='general'?650:worth(q))*.68/p.bomb
    }
  }
  return score
}
type Option={action:Play;next:Variant;score:number}
type Limits={ms?:number;cancelled?:()=>boolean;report?:(a:Play)=>void}
export function analyseVariant(game:Variant,difficulty:number,limits:Limits={}){
  const level=Number.isInteger(difficulty)?Math.max(0,Math.min(4,difficulty)):1
  const start=performance.now(),end=start+(limits.ms??budgets[level]!)
  // 直接调用和 Worker 都切断 WeakMap 中的底牌关联。落子前由宿主核验真实合法性。
  const g={...game},options:Option[]=[]
  let examined=0,replies=0,limited=false
  const stop=()=>limited||= performance.now()>=end||!!limits.cancelled?.()
  const result=(action?:Play)=>({action,examined,replies,limited,elapsed:performance.now()-start})
  const noise=[34,16,7,3,0][level]!
  for(const {action,next} of candidates(g)){
    if(options.length&&stop())break
    let score=evaluate(next,g.turn)
    if(score===win)return result(action)
    if(score!==-win){
      score+=Math.random()*noise
      if(next.checked&&actions(next).next().done)return result(action)
    }
    options.push({action,next,score})
    if(options.length===1)limits.report?.(action)
  }
  options.sort((a,b)=>b.score-a.score)
  const initial=options[0]?.action
  if(!initial||level<2||stop())return result(initial)
  limits.report?.(initial)
  // 站在对手角度取最不利的应手。未查完的分支不参与已查完分支的排名。
  let best:Play|undefined,top=-Infinity
  outer:for(const item of options.slice(0,[0,0,6,18,options.length][level])){
    if(stop())break
    let worst=Infinity
    if(goalOutcome(item.next))worst=item.score
    else for(const {next} of candidates(item.next)){
      if(stop())break outer
      replies++
      let v=evaluate(next,g.turn)
      if(next.checked&&Math.abs(v)<win&&actions(next).next().done)v=-win
      worst=Math.min(worst,v)
      if(worst<=top)continue outer
    }
    if(worst===Infinity)return result(item.action)
    examined++
    if(worst>top){top=worst;best=item.action;limits.report?.(best)}
  }
  return result(best??initial)
}
export function chooseVariant(g:Variant,level:number){return legalSuggestion(g,analyseVariant(g,level).action)}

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
  for(const a of casts(g)){
    const p=g.pieces.find(q=>q.at===a.from)
    let score=0
    if(a.op==='revive')score=worth(g.grave.find(q=>q.id===a.id)!)*1.2
    else if(p){
      if(a.op==='freeze'||a.op==='mute')score=worth(p)*(a.op==='freeze'?.74:.51)
      if(a.op==='clean'&&(p.muted||p.frozen||p.lives||p.bomb))score=worth(p)+24
      if(a.op==='shield')score=worth(p)*.32+(exposed(g,p)?45:0)
      if(a.op==='borrow'||a.op==='borrowRook')score=p.kind==='pawn'?19:11
      if(a.op==='bomb'&&p.kind==='pawn'&&!own.some(q=>q.kind==='general'&&near(p,q)))score=14
      if(a.op==='cupid'&&p.kind==='pawn'&&own.some(q=>q.at===a.to&&q.kind==='rook'))score=10
    }
    if(score>0)choices.push({a,score})
  }
  // 检查技能落地后的真实效果，尤其是复活定身和净化解围。
  let best:Cast|undefined,top=0
  const base=evaluate(g,side)
  for(const {a,score} of choices.sort((a,b)=>b.score-a.score).slice(0,16)){
    const next=afterSkill(g,a)
    if(!next)continue
    if(next.winner===side)return a
    if(next.end)continue
    const value=score+(evaluate(next,side)-base)*.45
    if(value>top){top=value;best=a}
  }
  return best
}
