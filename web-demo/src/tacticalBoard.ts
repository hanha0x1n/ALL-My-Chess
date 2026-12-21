// 战术和亮灯共用同一组试吃、回吃、将军和逃将查询。普通棋局仍走原棋规。
// 变体查询只看已公开的棋种、原位身份和技能效果，绝不提前抽取暗子。
import {tradesUp} from './pieces.ts'
import {legalMoves,type Game,type Piece,type Side} from './game.ts'
import {attackers,captureInfo,simulate,opposite,type Position} from './rules/movement.ts'
import {goalOutcome} from './variantGoals.ts'
import {casts,afterSkill,beforeChoices,beforeSkill,path,boardOf,previewAction,actions,type Variant} from './variant.ts'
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

// 只试守方眼前的一手。用公开盘面预演技能和合成，不揭面、不消耗次数或写入实战历史。
export function* defenses(g:Game, first:Piece) {
  const order=[first,...g.pieces.filter(p=>p.id!==first.id)]
  if ('rules' in g) {
    const view={...g} as Variant
    for (const p of order) {
      for (const a of actions(view,undefined,p.at)) {
        const after=previewAction(view,a)
        if (!after) continue
        const won=goalOutcome(after)?.winner===g.turn
        yield {from:a.from,to:a.to,after,won}
        // 走完这手还可用一次技能。定身、禁吃、护盾和复活等也可能救下被困的車。
        for(const choice of casts(after)){
          if(choice.op==='bomb'||choice.op==='borrow'||choice.op==='borrowRook')continue
          if(choice.op==='cupid'&&choice.from!==first.at)continue
          const saved=afterSkill(after,choice)
          if(saved)yield {from:a.from,to:a.to,after:saved,won:saved.winner===g.turn}
        }
      }
    }
    // 只有受术子能多走出新的空点，例如借車塞住马腿。走前施过法就不能再补走后技能。
    for(const choice of beforeChoices(view)){
      const prepared=beforeSkill(view,choice)!
      for(const a of actions(prepared,'walk',choice.from)){
        const after=previewAction(prepared,a)
        if(after)yield {from:a.from,to:a.to,after,won:goalOutcome(after)?.winner===g.turn}
      }
    }
    return
  }
  for (const p of order) {
    if (p.side!==g.turn) continue
    for (const step of legalMoves(g,p.at)) {
      const after=simulate(g,step.from,step.to)!
      yield {...step,after,won:false}
    }
  }
}
