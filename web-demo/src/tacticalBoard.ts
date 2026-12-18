// 战术和亮灯共用同一组试吃、回吃、将军和逃将查询。普通棋局仍走原棋规。
// 变体查询只看已公开的棋种、原位身份和技能效果，绝不提前抽取暗子。
import {legalMoves,type Game,type Piece,type Side} from './game.ts'
import {attackers,captureInfo,simulate,opposite,type Position} from './rules/movement.ts'
import {path,boardOf,previewAction,actions,type Variant} from './variant.ts'
import {isPosition} from './coordinates.ts'

export function tacticalBoard(g:Game){
  if(!('rules' in g))return {attackers,captureInfo,simulate,legalMoves}
  const v=g as Variant
  function attack(pieces:Piece[],to:number,side:Side){
    if(!isPosition(to))return []
    const b=boardOf(pieces)
    return pieces.filter(p=>p.side===side&&path(p,to,b,v.rules)!==undefined)
  }
  function trial(pos:Position,from:number,to:number){
    if(!isPosition(to))return
    // 允许在已结束的棋盘上临时移去配合棋子，检验它是否确实封住逃将路线。
    return previewAction({...v,pieces:pos.pieces,turn:pos.turn,end:undefined,winner:undefined},{op:'walk',from,to})
  }
  function capture(pieces:Piece[],from:number,to:number){
    const p=pieces.find(x=>x.at===from),victim=pieces.find(x=>x.at===to)
    if(!p||!victim||p.side===victim.side)return
    const after=trial({pieces,turn:p.side},from,to)
    if(!after)return
    const defenders=attack(after.pieces,to,opposite(p.side))
    const replies=defenders.filter(x=>trial(after,x.at,to))
    return {root:replies.length?'protected' as const:defenders.length?'pinned' as const:'unprotected' as const,defenders,replies}
  }
  return {attackers:attack,captureInfo:capture,simulate:trial,
    legalMoves:(pos:Game,at?:number)=>[...actions(pos as Variant,'walk',at)]}
}
