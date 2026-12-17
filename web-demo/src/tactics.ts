// 只读地比较走子前后局面，返回全部命中、默认主项与必播信息。棋规和胜负始终由 game.ts 决定。
import { finished, legalMoves, move, type Game, type Piece } from './game.ts'
import { attackers, captureInfo, simulate, type Position } from './rules/movement.ts'

export const words = {
  take:'吃', rook:'吃車', check:'将军', again:'再将', defend:'被将',
  center:'当头炮', fairy:'仙人指路', fork:'捉双', skewer:'串打', reveal:'闪击',
  advisor:'破士', elephant:'破象', trap:'打死車',
  pinRook:'将军抽車', pinHorse:'将军抽马', pinCannon:'将军抽炮',
  mate:'绝杀', battery:'重炮杀', stagger:'双車错', horse:'马后炮', double:'双将杀', corner:'挂角马', face:'对面笑',
} as const
export type Cue = keyof typeof words
// 同时匹配时按此顺序展示，保留其它命中供用户切换。
export const finishes = ['battery','stagger','horse','corner','double','face'] as const
export type Finish = typeof finishes[number]
const priority: Cue[] = [...finishes,'mate','pinRook','pinCannon','pinHorse','again','check',
  'trap','rook','reveal','skewer','fork','advisor','elephant','center','fairy','take']
const row = (p:number) => Math.floor(p/9)
const col = (p:number) => p%9

// 沿一条直线从近到远取子，横向不跨行。
function ray(pieces: Piece[], from:number, dx:number, dy:number) {
  return pieces.filter(p => {
    const x=col(p.at)-col(from), y=row(p.at)-row(from)
    return Math.sign(x)===dx && Math.sign(y)===dy
  }).sort((a,b)=>Math.abs(a.at-from)-Math.abs(b.at-from))
}
const directions = [[1,0],[-1,0],[0,1],[0,-1]] as const

// 只在引擎已确认将死后命名。移去配合子再试逃将，避免把远处的闲子算作杀法。
export function findFinishes(g:Game): Finish[] {
  if (g.end!=='checkmate' || !g.winner) return []
  const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
  const checks=attackers(g.pieces,king.at,g.winner)
  const hits=new Set<Finish>()
  if (checks.length>=2) hits.add('double')
  for (const piece of checks) {
    const x=col(piece.at)-col(king.at), y=row(piece.at)-row(king.at)
    if (piece.kind==='cannon') {
      const screen=ray(g.pieces,king.at,Math.sign(x),Math.sign(y))[0]!
      if (screen.side!==g.winner) continue
      if (screen.kind==='cannon') hits.add('battery')
      if (screen.kind==='horse' && Math.abs(screen.at-king.at)===(x ? 2 : 18)) hits.add('horse')
    }
    // 挂角马在对方九宫靠河的角上，攻击底线正中的将帅。
    if (piece.kind==='horse' && col(king.at)===4 && [0,9].includes(row(king.at)) &&
        Math.abs(x)===1 && Math.abs(y)===2) hits.add('corner')
    if (piece.kind==='rook' && g.pieces.some(p=>p.kind==='rook' && p.side===piece.side && p.id!==piece.id &&
      (x===0 ? Math.abs(col(p.at)-col(piece.at))===1 : Math.abs(row(p.at)-row(piece.at))===1) &&
      escapesWithout(p))) hits.add('stagger')
  }
  const leader=g.pieces.find(p=>p.side===g.winner && p.kind==='general')
  if (leader && escapesWithout(leader)) hits.add('face')
  return finishes.filter(id=>hits.has(id))

  function escapesWithout(guard:Piece) {
    const pos={turn:g.turn,pieces:g.pieces.filter(p=>p.id!==guard.id)}
    return [1,-1,9,-9].some(d=>simulate(pos,king.at,king.at+d))
  }
}

function canTake(pos: Position, target:Piece, id?:number) {
  return attackers(pos.pieces,target.at,pos.turn).some(p=>
    (id===undefined || id===p.id) && !!simulate(pos,p.at,target.at))
}

// 保守验证一层应手。能解围、反将、移走目标或兑回攻击子时，不报打死車。
function forcedLoss(g:Game, victim:Piece, trapped:boolean) {
  const replies=legalMoves(g)
  return replies.length>0 && replies.every(step=>{
    const next=move(g,step.from,step.to)!
    if (finished(next) || next.checked) return false
    const target=next.pieces.find(p=>p.id===victim.id)!
    if (!trapped) return canTake(next,target)
    return attackers(next.pieces,target.at,next.turn).some(p=>
      captureInfo(next.pieces,p.at,target.at)?.replies.length===0)
  })
}

// 车或炮在同一方向依次瞄准两子。炮要先越过一个炮架，前子移开后仍需能吃到后子。
function lineTargets(g:Game, p:Piece) {
  if (p.kind!=='rook' && p.kind!=='cannon') return false
  return directions.some(([dx,dy])=>{
    const line=ray(g.pieces,p.at,dx,dy).slice(p.kind==='cannon'?1:0)
    const first=line[0], second=line[1]
    // 将帅不是可吃目标。例如当头炮瞄着中卒与将，不能因此报串打。
    if (!first || !second || first.side===p.side || second.side===p.side ||
        second.kind==='general' || !captureInfo(g.pieces,p.at,first.at)) return false
    const cleared=g.pieces.filter(q=>q.id!==first.id)
    return !!captureInfo(cleared,p.at,second.at)
  })
}

export interface Feedback {
  hits: Cue[]
  main?: Cue
  mates: Finish[]
  capture?: 'rook'|'take'
  check?: 'again'|'check'
}

// ply 为正式着数。沙盘没有正式开局身份，重放时只读取游标以前的棋步。
export function analyse(before:Game, g:Game, ply:number, previous?:Game):Feedback {
  const hits=new Set<Cue>()
  const step=g.last!
  const actor=g.pieces.find(p=>p.at===step.to)!
  const victim=before.pieces.find(p=>p.at===step.to)
  const capture=victim ? victim.kind==='rook' ? 'rook' : 'take' : undefined
  const check=g.checked ? previous?.checked && previous.turn===g.turn ? 'again' : 'check' : undefined
  if (capture) hits.add(capture)
  if (check) hits.add(check)
  if (victim?.kind==='advisor') hits.add('advisor')
  if (victim?.kind==='elephant') hits.add('elephant')
  if (ply===1 && before.turn==='red' && before.pieces.length===32) {
    if (actor.kind==='cannon' && [64,70].includes(step.from) && step.to===67) hits.add('center')
    if (actor.kind==='pawn' && [56,60].includes(step.from) && step.to===step.from-9) hits.add('fairy')
  }
  const mates=findFinishes(g)
  if (g.end==='checkmate') {
    for (const id of mates) hits.add(id)
    if (!mates.length) hits.add('mate')
  } else if (!finished(g)) {
    const attacks={turn:before.turn,pieces:g.pieces}
    const direct=new Set<number>()
    let fresh=false
    // 同一攻击原本就存在时不重复算作新战术。以 id 追踪棋子，方向与翻转无关。
    for (const target of g.pieces) {
      if (target.side!==g.turn) continue
      const king=target.kind==='general'
      const now=attackers(g.pieces,target.at,before.turn)
      if (!now.length) continue
      const prior=attackers(before.pieces,target.at,before.turn)
      let created=false
      for (const a of now) {
        if (!king && !simulate(attacks,a.at,target.at)) continue
        if (a.id===actor.id && !king) direct.add(target.id)
        if (prior.some(old=>old.id===a.id && (king || simulate(before,old.at,target.at)))) continue
        if (a.id!==actor.id) hits.add('reveal')
        else fresh=true
        created=true
      }
      if (!created || king) continue
      if (check && ['rook','horse','cannon'].includes(target.kind) && forcedLoss(g,target,false))
        hits.add(target.kind==='rook'?'pinRook':target.kind==='horse'?'pinHorse':'pinCannon')
      if (!check && target.kind==='rook' && forcedLoss(g,target,true)) hits.add('trap')
    }
    if (fresh && direct.size>=2) hits.add('fork')
    if (lineTargets(g,actor) && !lineTargets(before,before.pieces.find(p=>p.id===actor.id)!)) {
      hits.add('skewer')
      hits.add('fork')
    }
  }
  const ordered=priority.filter(id=>hits.has(id))
  return {hits:ordered,main:ordered[0],mates,capture,check}
}

// 基础吃子和将军不受战术开关影响。组合语音已包含“将军”，避免重复播报。
export function playlist(info: Feedback, tactics:boolean, defending:boolean) {
  const main=info.main
  const combined=tactics && main?.startsWith('pin')
  const queue: Cue[]=[]
  if (combined && main) queue.push(main)
  else if (info.check) queue.push(info.check==='again' ? 'again' : defending?'defend':'check')
  if (info.capture) queue.push(info.capture)
  if (tactics && main && !combined && !queue.includes(main) && main!=='check' && main!=='again')
    queue.push(main)
  return queue
}
