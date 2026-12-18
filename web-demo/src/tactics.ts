// 只读地比较走子前后局面，返回全部命中、默认主项与必播信息。棋规和胜负始终由 game.ts 决定。
import { finished, type Game, type Piece } from './game.ts'
import { tradesUp } from './pieces.ts'
import type {captureInfo} from './rules/movement.ts'
import {tacticalBoard} from './tacticalBoard.ts'
import type {Variant} from './variant.ts'
import {opening} from './pieces.ts'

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
const has=(p:Piece,k:Piece['kind'])=>p.kind===k||p.extra===k
const major = (p:Piece) => has(p,'rook') || has(p,'horse') || has(p,'cannon')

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
  const {attackers,simulate}=tacticalBoard(g)
  const checks=attackers(g.pieces,king.at,g.winner)
  const hits=new Set<Finish>()
  if (checks.length>=2) hits.add('double')
  for (const piece of checks) {
    const x=col(piece.at)-col(king.at), y=row(piece.at)-row(king.at)
    if (has(piece,'cannon') && (!x||!y)) {
      const screen=ray(g.pieces,king.at,Math.sign(x),Math.sign(y))[0]!
      if (screen.id!==piece.id && screen.side===g.winner) {
        if (has(screen,'cannon')) hits.add('battery')
        if (has(screen,'horse') && Math.abs(screen.at-king.at)===(x ? 2 : 18)) hits.add('horse')
      }
    }
    if (has(piece,'rook') && (!x||!y) && g.pieces.some(p=>has(p,'rook') && p.side===piece.side && p.id!==piece.id &&
      (x===0 ? Math.abs(col(p.at)-col(piece.at))===1 : Math.abs(row(p.at)-row(piece.at))===1) &&
      escapesWithout(p))) hits.add('stagger')
  }
  // 八角马与将帅在同一九宫的对角，最后将军的往往是另一子。
  if (cornerSquare(king.at) && g.pieces.some(p=>p.side===g.winner && has(p,'horse') && !p.frozen && !p.muted &&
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

// 被将时，保护子可能只是不能立即应将，仍然是根。检查保护线是否被牵制，
// 只排除会暴露新将军线的保护子，不让另一路已存在的将军把全盘保护都变成假根。
function canWinTarget(g:Game, attacker:Piece, target:Piece,
    info:NonNullable<ReturnType<typeof captureInfo>>, checking:Piece[]) {
  if (['pawn','horse','cannon'].includes(attacker.kind) && tradesUp(attacker,target)) return true
  if (info.replies.length) return false
  if (!info.defenders.length) return true
  const king=g.pieces.find(p=>p.side===target.side && p.kind==='general')!
  return !info.defenders.some(guard=>{
    // 将帅自己回吃必须安全，已由上面的合法回吃检查覆盖。
    if (guard.kind==='general') return false
    const board=g.pieces.filter(p=>p.id!==attacker.id && p.id!==target.id)
      .map(p=>p.id===guard.id ? {...p,at:target.at} : p)
    return tacticalBoard(g).attackers(board,king.at,attacker.side).every(p=>checking.some(c=>c.id===p.id))
  })
}

// 若对手能合法吃掉将军子且不亏回吃代价（白吃或以小换大），不额外报抽子。
function sacrificesChecker(g:Game, checking:Piece[]) {
  const {attackers,captureInfo}=tacticalBoard(g)
  return checking.some(checker=>attackers(g.pieces,checker.at,g.turn).some(defender=>{
    const info=captureInfo(g.pieces,defender.at,checker.at)
    return info && (info.replies.length===0 || tradesUp(defender,checker))
  }))
}

// 打死車只看这辆車当前的活动范围。检查它能否兑車或落到安全点，不推演其它棋子的应招。
function trapsRook(g:Game, victim:Piece) {
  const {legalMoves,simulate,attackers,captureInfo}=tacticalBoard(g)
  return legalMoves(g,victim.at).every(({from,to})=>{
    if (g.pieces.some(p=>p.at===to && p.kind==='rook')) return false
    const pos=simulate(g,from,to)!
    return attackers(pos.pieces,to,pos.turn).some(p=>{
      const info=captureInfo(pos.pieces,p.at,to)
      return info && (!info.replies.length || tradesUp(p,victim))
    })
  })
}

// 捉双和串打都要求攻击子不会当场被吃。用合法试吃过滤牵制、将帅照面、定身等假攻击。
function canTakeActor(g:Game,actor:Piece) {
  const board=tacticalBoard(g)
  return board.attackers(g.pieces,actor.at,g.turn)
    .some(p=>board.captureInfo(g.pieces,p.at,actor.at))
}

// 每对无根大子只归一类。三者同行或同列且 Z 在外侧是串打，其他有效双攻是捉双。
function pairCue(g:Game, z:Piece, x:Piece, y:Piece): 'fork'|'skewer'|undefined {
  const pieces=g.pieces
  const {captureInfo}=tacticalBoard(g)
  const aligned = (row(z.at)===row(x.at) && row(z.at)===row(y.at)) ||
    (col(z.at)===col(x.at) && col(z.at)===col(y.at))
  const outside = z.at<Math.min(x.at,y.at) || z.at>Math.max(x.at,y.at)
  const loose=(board:Piece[],p:Piece)=>captureInfo(board,z.at,p.at)?.replies.length===0
  if (aligned && outside) {
    if (!has(z,'rook') && !has(z,'cannon')) return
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
  const {attackers,captureInfo}=tacticalBoard(g)
  const action=(g as Partial<Variant>).action
  const source=before.pieces.find(p=>p.at===step.from)
  const moved=!action||action.op==='walk'||action.op==='borrow'
  const victim=moved?(action?.taken!==undefined?opening().find(p=>p.id===action.taken):before.pieces.find(p=>p.at===step.to)):undefined
  const openingPiece=source??actor
  const capture=victim ? victim.side===before.turn?'take':has(victim,'rook') ? 'rook' : 'take' : undefined
  const check=g.checked ? previous?.checked && previous.turn===g.turn ? 'again' : 'check' : undefined
  if (capture) hits.add(capture)
  if (check) hits.add(check)
  // 破士、破象只描述落子前已经明置的防守子，不能用吃完才知道的身份命名。
  if (!before.pieces.find(p=>p.at===step.to)?.covered && victim?.side===g.turn) {
    if (victim.kind==='advisor') hits.add('advisor')
    if (victim.kind==='elephant') hits.add('elephant')
  }
  if (moved && ply===1 && before.turn==='red' && before.pieces.length===32) {
    if (openingPiece.kind==='horse' && ((step.from===82 && step.to===65) || (step.from===88 && step.to===69))) hits.add('knight')
    if (openingPiece.kind==='elephant' && [83,87].includes(step.from) && step.to===67) hits.add('bishop')
    if (openingPiece.kind==='cannon' && [64,70].includes(step.from) && step.to===67) hits.add('center')
    if (openingPiece.kind==='pawn' && [56,60].includes(step.from) && step.to===step.from-9) hits.add('fairy')
  }
  const mates=findFinishes(g)
  if (g.end==='checkmate') {
    for (const id of mates) hits.add(id)
    if (!mates.length) hits.add('mate')
  } else if (!finished(g)) {
    let checking:Piece[]=[]
    let allowPin=false
    // 移开蹩腿子也能造成马将军。只认落子后唯一的将军子，不限本手移动的棋子。
    if (check) {
      const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
      checking=attackers(g.pieces,king.at,before.turn)
      allowPin=!sacrificesChecker(g,checking)
      const horse=checking.length===1 ? checking[0] : undefined
      if (horse && has(horse,'horse') && Math.abs(row(king.at)-row(horse.at))*Math.abs(col(king.at)-col(horse.at))===2) {
        if (cornerSquare(horse.at)) hits.add('hook')
        if ([11,15,74,78].includes(horse.at)) hits.add('stable')
      }
    }
    const targets=g.pieces.filter(p=>p.side===g.turn && major(p))
    const priorActor=before.pieces.find(p=>p.id===actor.id)??source
    // X、Y 都是走前走后未动的敌方車马炮。逐对比较，防止原有攻击重复播报。
    if(actor.side===before.turn && action?.op!=='freeze' && action?.op!=='mute' &&
        !canTakeActor(g,actor))for (const [i,x] of targets.entries()) {
      for (const y of targets.slice(i+1)) {
        const cue=pairCue(g,actor,x,y)
        if (cue && (!priorActor || pairCue(before,priorActor,x,y)!==cue)) hits.add(cue)
      }
    }
    // 闪击只计新出现的单向攻击。解将后恢复的旧攻击线和双方能当场互吃的关系均排除。
    const newAttackers=new Set<number>()
    for (const target of targets) {
      const previousLines=attackers(before.pieces,target.at,before.turn)
      // 闪将时，让开将军线路的兵卒也可以抽子。只按本手新形成的合法威胁判定。
      let pin=false, rookThreat=false
      for (const a of attackers(g.pieces,target.at,before.turn)) {
        const info=captureInfo(g.pieces,a.at,target.at)
        if (!info) continue
        const old=before.pieces.find(p=>p.id===a.id)
        if (old && before.pieces.some(p=>p.id===target.id) && captureInfo(before.pieces,old.at,target.at)) continue
        if (allowPin && canWinTarget(g,a,target,info,checking)) pin=true
        if (!check && has(target,'rook') && (!info.replies.length || tradesUp(a,target))) rookThreat=true
        if (a.kind!=='general' && !previousLines.some(p=>p.id===a.id) &&
            !captureInfo(g.pieces,target.at,a.at)) newAttackers.add(a.id)
      }
      if (pin)
        hits.add(has(target,'rook')?'pinRook':has(target,'horse')?'pinHorse':'pinCannon')
      if (rookThreat && trapsRook(g,target)) hits.add('trap')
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
