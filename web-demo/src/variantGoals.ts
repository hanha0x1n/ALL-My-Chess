// 创造目标的进度和胜负。裁判、落点与 AI 使用同一个结果。连将记录不会因对方应将而清空。
import type {Side,Piece} from './pieces.ts'
import {opposite} from './rules/movement.ts'
import {hasKind} from './variantMoves.ts'
import type {Variant} from './variant.ts'

export const goals={normal:'常规胜负',ten:'吃 10 子',rooks:'对方双車全丢',checks:'12 连将'} as const
export type Goal=keyof typeof goals

// 棋子编号、技能倒计时和累计次数不能把相同的将军局面伪装成新局面。
export function checkKey(pieces:Piece[]){
  return pieces.map(p=>[p.at,p.side,[p.kind,p.extra].sort().join('/'),p.covered].join(':')).sort().join('|')
}
export function progress(g:Variant,side:Side){
  switch(g.rules.goal){
    case 'checks':return g.stats[side].checks.length
    case 'ten':return g.stats[side].score
    case 'rooks':return g.grave.filter(p=>p.side!==side&&hasKind(p,'rook')).length
    default:return 0
  }
}
export function goalOutcome(g:Variant):{winner?:Side;reason:string}|undefined{
  const alive=(s:Side)=>g.pieces.some(p=>p.side===s&&p.kind==='general')
  const r=alive('red'),b=alive('black')
  if(!r||!b)return {winner:r?'red':b?'black':undefined,reason:!r&&!b?'将帅同时阵亡':'将帅阵亡'}
  const goal=g.rules.goal
  if(goal==='normal')return
  const side=opposite(g.turn)
  if(goal==='rooks'){
    const red=progress(g,'red')>=2,black=progress(g,'black')>=2
    if(red||black)return {winner:red&&black?undefined:red?'red':'black',reason:red&&black?'双方双車全丢':goals.rooks}
  }else if(progress(g,side)>=(goal==='ten'?10:12))return {winner:side,reason:goals[goal]}
}
