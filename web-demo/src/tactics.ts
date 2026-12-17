// 只读地比较走子前后局面，返回全部命中、默认主项与必播信息。棋规和胜负始终由 game.ts 决定。
import { finished, legalMoves, move, type Game, type Piece } from './game.ts'
import { tradesUp } from './pieces.ts'
import { attackers, captureInfo, simulate } from './rules/movement.ts'

export const words = {
  take:'吃', rook:'吃車', check:'将军', again:'再将',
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
// 开局和将死单列。普通行棋先选将军组合，再选战术，最后才是吃子类基础词。
const openings = ['center','fairy','knight','bishop'] as const
const checks = ['again','check'] as const
const captures = ['rook','advisor','elephant','take'] as const
const basic = new Set<Cue>([...checks,...captures])
const priority: Cue[] = [
  ...finishes,'mate',...openings,
  'pinRook','pinCannon','pinHorse','hook','stable',...checks,
  'fork','skewer','reveal','trap',...captures,
]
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

// 遍历一轮合法应手。只要能解围、反将或结束对局，就不提前报必得子。
function afterEveryReply(g:Game, victim:Piece, test:(next:Game, target:Piece)=>boolean) {
  const replies=legalMoves(g)
  return replies.length>0 && replies.every(step=>{
    const next=move(g,step.from,step.to)!
    if (finished(next) || next.checked) return false
    return test(next,next.pieces.find(p=>p.id===victim.id)!)
  })
}

// 抽子允许兵卒换車马炮、马炮换車。其它攻击仍须无根，不能只看攻击方向。
function canWinTarget(attacker:Piece, target:Piece, replies:number) {
  return replies===0 || (['pawn','horse','cannon'].includes(attacker.kind) && tradesUp(attacker,target))
}

// 若对手能合法吃掉将军子且不亏回吃代价（白吃或以小换大），不额外报抽子。
function sacrificesChecker(g:Game, checking:Piece[]) {
  return checking.some(checker=>attackers(g.pieces,checker.at,g.turn).some(defender=>{
    const info=captureInfo(g.pieces,defender.at,checker.at)
    return info && (info.replies.length===0 || tradesUp(defender,checker))
  }))
}

// 应将可能解除牵制或补根。每种应手之后都要用本手新增的攻击重新试吃。
function winsTarget(g:Game, victim:Piece, threats:Set<number>) {
  return threats.size>0 && afterEveryReply(g,victim,(next,target)=>
    attackers(next.pieces,target.at,next.turn).some(p=>{
      if (!threats.has(p.id)) return false
      const info=captureInfo(next.pieces,p.at,target.at)
      return info && canWinTarget(p,target,info.replies.length)
    }))
}

// 打死車独立判断所有攻击者，允许用小子换車。
function trapsRook(g:Game, victim:Piece) {
  return afterEveryReply(g,victim,(next,target)=>
    attackers(next.pieces,target.at,next.turn).some(p=>{
      const info=captureInfo(next.pieces,p.at,target.at)
      return info && (!info.replies.length || tradesUp(p,target))
    }))
}

// 每对无根大子只归一类。三者同行或同列且 Z 在外侧是串打，其他有效双攻是捉双。
function pairCue(pieces:Piece[], z:Piece, x:Piece, y:Piece): 'fork'|'skewer'|undefined {
  const aligned = (row(z.at)===row(x.at) && row(z.at)===row(y.at)) ||
    (col(z.at)===col(x.at) && col(z.at)===col(y.at))
  const outside = z.at<Math.min(x.at,y.at) || z.at>Math.max(x.at,y.at)
  const loose=(board:Piece[],p:Piece)=>captureInfo(board,z.at,p.at)?.replies.length===0
  if (aligned && outside) {
    if (z.kind!=='rook' && z.kind!=='cannon') return
    // 串打先验近子，移开后再验远子。炮架、障碍、将帅安全和真根均由试吃检查。
    const [near,far]=Math.abs(z.at-x.at)<Math.abs(z.at-y.at) ? [x,y] : [y,x]
    if (loose(pieces,near) && loose(pieces.filter(p=>p.id!==near.id),far)) return 'skewer'
  } else if (loose(pieces,x) && loose(pieces,y)) {
    return 'fork'
  }
}

export interface Feedback {
  hits: Cue[]
  main?: Cue
  mates: Finish[]
  capture?: 'rook'|'take'
  check?: 'again'|'check'
}

// ply 为正式着数。从初始局面推演时也可命中开局词，重放只读取游标以前的棋步。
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
    let allowPin=false
    // 移开蹩腿子也能造成马将军。只认落子后唯一的将军子，不限本手移动的棋子。
    if (check) {
      const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
      const checking=attackers(g.pieces,king.at,before.turn)
      allowPin=!sacrificesChecker(g,checking)
      const horse=checking.length===1 ? checking[0] : undefined
      if (horse?.kind==='horse') {
        if (cornerSquare(horse.at)) hits.add('hook')
        if ([11,15,74,78].includes(horse.at)) hits.add('stable')
      }
    }
    const targets=g.pieces.filter(p=>p.side===g.turn && major(p))
    const priorActor=before.pieces.find(p=>p.id===actor.id)!
    // X、Y 都是走前走后未动的敌方車马炮。逐对比较，防止原有攻击重复播报。
    for (const [i,x] of targets.entries()) {
      for (const y of targets.slice(i+1)) {
        const cue=pairCue(g.pieces,actor,x,y)
        if (cue && pairCue(before.pieces,priorActor,x,y)!==cue) hits.add(cue)
      }
    }
    // 闪击只计新出现的单向攻击。解将后恢复的旧攻击线和双方能当场互吃的关系均排除。
    const newAttackers=new Set<number>()
    for (const target of targets) {
      const previousLines=attackers(before.pieces,target.at,before.turn)
      const pinThreats=new Set<number>()
      let created=false
      for (const a of attackers(g.pieces,target.at,before.turn)) {
        const info=captureInfo(g.pieces,a.at,target.at)
        if (!info) continue
        const old=before.pieces.find(p=>p.id===a.id)!
        if (captureInfo(before.pieces,old.at,target.at)) continue
        if (allowPin && canWinTarget(a,target,info.replies.length)) pinThreats.add(a.id)
        if (a.kind!=='general' && !previousLines.some(p=>p.id===a.id) &&
            !captureInfo(g.pieces,target.at,a.at)) newAttackers.add(a.id)
        created=true
      }
      if (!created) continue
      if (allowPin && winsTarget(g,target,pinThreats))
        hits.add(target.kind==='rook'?'pinRook':target.kind==='horse'?'pinHorse':'pinCannon')
      if (!check && target.kind==='rook' && trapsRook(g,target)) hits.add('trap')
    }
    if (newAttackers.size>=2) hits.add('reveal')
  }
  const ordered=priority.filter(id=>hits.has(id))
  return {hits:ordered,main:ordered[0],mates,capture,check}
}

// 关闭战术语音时仍按同一顺序选一项基础词。将军不因当前执方或翻转而改名。
export function voiceCue(info: Feedback, tactics:boolean): Cue | undefined {
  return tactics ? info.main : info.hits.find(id=>basic.has(id))
}
