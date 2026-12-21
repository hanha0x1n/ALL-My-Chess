// 创造目标的进度和胜负。裁判、落点与 AI 使用同一个结果。连将记录不会因对方应将而清空。
import type {Side,Piece} from './pieces.ts'
import {opposite} from './rules/movement.ts'
import {hasKind} from './variantMoves.ts'
import type {Variant} from './variant.ts'

export const goals={normal:'常规胜负',twelve:'吃 12 子',army:'对方双車双马全丢',checks:'12 连将'} as const
export type Goal=keyof typeof goals

// 棋子编号、技能倒计时和累计次数不能把相同的将军局面伪装成新局面。
export function checkKey(pieces:Piece[]){
  return pieces.map(p=>[p.at,p.side,[p.kind,p.extra].sort().join('/'),p.covered].join(':')).sort().join('|')
}
export function progress(g:Variant,side:Side){
  switch(g.rules.goal){
    case 'checks':return g.stats[side].checks.length
    case 'twelve':return g.stats[side].score
    case 'army':{
      // 一枚車马合成子阵亡时同时损失一車一马。复活会从阵亡表移除成品。
      const losses=(kind:'rook'|'horse')=>Math.min(2,g.grave.filter(p=>p.side!==side&&hasKind(p,kind)).length)
      return losses('rook')+losses('horse')
    }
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
  if(goal==='army'||goal==='twelve'){
    const limit=goal==='army'?4:12
    const red=progress(g,'red')>=limit,black=progress(g,'black')>=limit
    if(red||black)return {winner:red&&black?undefined:red?'red':'black',reason:red&&black?(goal==='army'?'双方双車双马全丢':'双方同时吃满 12 子'):goals[goal]}
  }else if(progress(g,side)>=12)return {winner:side,reason:goals[goal]}
}
