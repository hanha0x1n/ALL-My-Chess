// 战术和亮灯共用同一组试吃、回吃、将军和逃将查询。普通棋局仍走原棋规。
// 变体查询只看已公开的棋种、原位身份和技能效果，绝不提前抽取暗子。
import {tradesUp} from './pieces.ts'
import {legalMoves,type Game,type Piece,type Side} from './game.ts'
import {attackers,captureInfo,simulate,opposite,type Position} from './rules/movement.ts'
import {candidates,path,boardOf,previewAction,type Variant} from './variant.ts'
import {isPosition} from './coordinates.ts'

export function tacticalBoard(g:Game){
  if(!('rules' in g))return {attackers,captureInfo,simulate}
  const v=g as Variant
  function attack(pieces:Piece[],to:number,side:Side,ply=v.ply){
    if(!isPosition(to))return []
    const b=boardOf(pieces)
    return pieces.filter(p=>p.side===side&&path(p,to,b,v.rules,ply)!==undefined)
  }
  function trial(pos:Position,from:number,to:number,ply=v.ply){
    if(!isPosition(to))return
    // 允许在已结束的棋盘上临时移去配合棋子，检验它是否确实封住逃将路线。
    return previewAction({...v,ply,pieces:pos.pieces,turn:pos.turn,end:undefined,winner:undefined},{op:'walk',from,to})
  }
  function capture(pieces:Piece[],from:number,to:number){
    const p=pieces.find(x=>x.at===from),victim=pieces.find(x=>x.at===to)
    if(!p||!victim||p.side===victim.side)return
    // 判根只检查当下吃与回吃。不能预支对方下一手的引信结算。
    const instant=pieces.some(q=>q.bomb)?pieces.map(q=>q.bomb?{...q,bomb:undefined}:q):pieces
    const after=trial({pieces:instant,turn:p.side},from,to)
    if(!after||after.pieces.some(q=>q.id===victim.id))return
    const attacker=after.pieces.find(q=>q.id===p.id)
    const square=attacker?.at??to
    const defenders=attacker?attack(after.pieces,square,opposite(p.side),after.ply):[]
    const replies=defenders.filter(x=>{
      const reply=trial(after,x.at,square,after.ply)
      return reply&&!reply.pieces.some(q=>q.id===p.id)
    })
    return {root:replies.length?'protected' as const:defenders.length?'pinned' as const:'unprotected' as const,defenders,replies}
  }
  return {attackers:attack,captureInfo:capture,simulate:trial}
}

// 落点和威胁灯都按合法吃法判断。能回吃只说明有根，拿马换兵仍然亏子。
export function exposed(g: Game, target: Piece) {
  if (target.kind === 'general') return false
  const { at, side } = target
  const {attackers,captureInfo}=tacticalBoard(g)
  return attackers(g.pieces, at, opposite(side)).some(piece => {
    const info = captureInfo(g.pieces, piece.at, at)
    return !!info && (!info.replies.length || tradesUp(piece, target))
  })
}

// 打死車仅检查被攻車本身的合法走法。保留已生效的技能，不假定下回合会施法或合成。
export function* rookMoves(g:Game,rook:Piece) {
  if('rules' in g){
    for(const {action,next} of candidates(g as Variant,'walk',rook.at)){
      yield {to:action.to,after:next}
    }
    return
  }
  for(const {to} of legalMoves(g,rook.at)){
    yield {to,after:simulate(g,rook.at,to)!}
  }
}
