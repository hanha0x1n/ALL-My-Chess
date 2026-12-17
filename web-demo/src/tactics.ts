// 只读地比较走子前后局面，返回全部命中、默认主项与必播信息。棋规和胜负始终由 game.ts 决定。
import { finished, legalMoves, move, type Game, type Piece } from './game.ts'
import { tradesUp } from './pieces.ts'
import { attackers, captureInfo, simulate, type Position } from './rules/movement.ts'

export const words = {
  take:'吃', rook:'吃車', check:'将军', again:'再将', defend:'被将',
  knight:'起马局', bishop:'飞象局', hook:'挂角马将军', stable:'卧槽马将军',
  center:'当头炮', fairy:'仙人指路', fork:'捉双', skewer:'串打', reveal:'闪击',
  advisor:'破士', elephant:'破象', trap:'打死車',
  pinRook:'将军抽車', pinHorse:'将军抽马', pinCannon:'将军抽炮',
  mate:'绝杀', battery:'重炮', stagger:'双車错', horse:'马后炮', double:'双将', corner:'八角马', face:'对面笑',
} as const
export type Cue = keyof typeof words
// 同时匹配时按此顺序展示，保留其它命中供用户切换。
export const finishes = ['battery','stagger','horse','corner','double','face'] as const
export type Finish = typeof finishes[number]
const priority: Cue[] = [...finishes,'mate','pinRook','pinCannon','pinHorse','hook','stable','again','check',
  'trap','rook','reveal','skewer','fork','advisor','elephant','center','fairy','knight','bishop','take']
const row = (p:number) => Math.floor(p/9)
const col = (p:number) => p%9

// 从对方底线数，区分九宫角和九宫外的卧槽位。翻转视角不改实际点号。
const cornerSquare = (at:number) => [3,5].includes(col(at)) && [0,2,7,9].includes(row(at))
const major = (p:Piece) => p.kind==='rook' || p.kind==='horse' || p.kind==='cannon'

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
    if (piece.kind==='rook' && g.pieces.some(p=>p.kind==='rook' && p.side===piece.side && p.id!==piece.id &&
      (x===0 ? Math.abs(col(p.at)-col(piece.at))===1 : Math.abs(row(p.at)-row(piece.at))===1) &&
      escapesWithout(p))) hits.add('stagger')
  }
  // 八角马与将帅在同一九宫的对角，最后将军的往往是另一子。
  if (cornerSquare(king.at) && g.pieces.some(p=>p.side===g.winner && p.kind==='horse' &&
    cornerSquare(p.at) && Math.abs(row(p.at)-row(king.at))===2 && Math.abs(col(p.at)-col(king.at))===2))
    hits.add('corner')
  const leader=g.pieces.find(p=>p.side===g.winner && p.kind==='general')
  if (leader && escapesWithout(leader)) hits.add('face')
  return finishes.filter(id=>hits.has(id))

  function escapesWithout(guard:Piece) {
    const pos={turn:g.turn,pieces:g.pieces.filter(p=>p.id!==guard.id)}
    return [1,-1,9,-9].some(d=>simulate(pos,king.at,king.at+d))
  }
}

function canTake(pos: Position, target:Piece) {
  return attackers(pos.pieces,target.at,pos.turn).some(p=>
    !!simulate(pos,p.at,target.at))
}

// 保守验证一层应手。逃出、反将或兑車均可解围，马炮换車仍算丢車。
function forcedLoss(g:Game, victim:Piece, trapped:boolean) {
  const replies=legalMoves(g)
  return replies.length>0 && replies.every(step=>{
    const next=move(g,step.from,step.to)!
    if (finished(next) || next.checked) return false
    const target=next.pieces.find(p=>p.id===victim.id)!
    if (!trapped) return canTake(next,target)
    return attackers(next.pieces,target.at,next.turn).some(p=>{
      const info=captureInfo(next.pieces,p.at,target.at)
      return info && (!info.replies.length || tradesUp(p,target))
    })
  })
}

// 车或炮在同一方向依次瞄准两子。炮要先越过一个炮架，前子移开后仍需能吃到后子。
function lineTargets(g:Game, p:Piece) {
  if (p.kind!=='rook' && p.kind!=='cannon') return false
  return directions.some(([dx,dy])=>{
    const line=ray(g.pieces,p.at,dx,dy).slice(p.kind==='cannon'?1:0)
    const first=line[0], second=line[1]
    // 只有两个无根大子才算。前子移开后重新检查炮架、马腿与后子的合法回吃。
    if (!first || !second || !major(first) || !major(second) ||
        captureInfo(g.pieces,p.at,first.at)?.replies.length!==0) return false
    const cleared=g.pieces.filter(q=>q.id!==first.id)
    return captureInfo(cleared,p.at,second.at)?.replies.length===0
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
    if (actor.kind==='horse' && ((step.from===82 && step.to===65) || (step.from===88 && step.to===69))) hits.add('knight')
    if (actor.kind==='elephant' && [83,87].includes(step.from) && step.to===67) hits.add('bishop')
    if (actor.kind==='cannon' && [64,70].includes(step.from) && step.to===67) hits.add('center')
    if (actor.kind==='pawn' && [56,60].includes(step.from) && step.to===step.from-9) hits.add('fairy')
  }
  const mates=findFinishes(g)
  if (g.end==='checkmate') {
    for (const id of mates) hits.add(id)
    if (!mates.length) hits.add('mate')
  } else if (!finished(g)) {
    // 看真正将军的马，不能因九宫角上恰好另有一匹马而误报。
    if (check) {
      const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
      for (const a of attackers(g.pieces,king.at,before.turn)) {
        if (a.kind!=='horse') continue
        if (cornerSquare(a.at)) hits.add('hook')
        if ([11,15,74,78].includes(a.at)) hits.add('stable')
      }
    }
    const direct=new Set<number>()
    const newAttackers=new Set<number>()
    let fresh=false
    // 按攻击者和目标的身份对比。捉双数无根目标，闪击数本步新产生进攻的不同棋子。
    for (const target of g.pieces) {
      if (target.side!==g.turn || !major(target)) continue
      let created=false
      for (const a of attackers(g.pieces,target.at,before.turn)) {
        const info=captureInfo(g.pieces,a.at,target.at)
        if (!info) continue
        const loose=a.id===actor.id && !info.replies.length
        if (loose) direct.add(target.id)
        const old=before.pieces.find(p=>p.id===a.id)!
        const prior=captureInfo(before.pieces,old.at,target.at)
        if (loose && !prior) fresh=true
        if (prior) continue
        if (a.kind!=='general') newAttackers.add(a.id)
        created=true
      }
      if (!created) continue
      if (check && forcedLoss(g,target,false))
        hits.add(target.kind==='rook'?'pinRook':target.kind==='horse'?'pinHorse':'pinCannon')
      if (!check && target.kind==='rook' && forcedLoss(g,target,true)) hits.add('trap')
    }
    if (newAttackers.size>=2) hits.add('reveal')
    if (fresh && direct.size>=2) hits.add('fork')
    if (lineTargets(g,actor) && !lineTargets(before,before.pieces.find(p=>p.id===actor.id)!)) {
      hits.add('skewer')
      hits.add('fork')
    }
  }
  const ordered=priority.filter(id=>hits.has(id))
  return {hits:ordered,main:ordered[0],mates,capture,check}
}

// 只选择一个可播放的术语。关闭战术语音时只在基础项中选，避免组合播报叠加。
export function voiceCue(info: Feedback, tactics:boolean, defending:boolean): Cue | undefined {
  const cue=tactics ? info.main : info.check ?? info.capture
  return cue==='check' && defending ? 'defend' : cue
}
