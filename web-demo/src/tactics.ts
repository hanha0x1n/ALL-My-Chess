// 只读地比较走子前后局面，返回全部命中、默认主项与必播信息。棋规和胜负始终由 game.ts 决定。
import { finished, forbiddenCheck, type Game, type Piece } from './game.ts'
import { tradesUp } from './pieces.ts'
import type {captureInfo} from './rules/movement.ts'
import {rookMoves,exposed,tacticalBoard} from './tacticalBoard.ts'
import type {Variant} from './variant.ts'

export const words = {
  take:'吃', rook:'吃車', check:'将军', again:'再将',
  knight:'起马局', bishop:'飞象局', hook:'挂角马将军', stable:'卧槽马将军',
  center:'当头炮', fairy:'仙人指路', fork:'捉双', skewer:'串打', reveal:'闪击',
  advisor:'破士', elephant:'破象', trap:'打死車',
  pinRook:'将军抽車', pinHorse:'将军抽马', pinCannon:'将军抽炮',
  moon:'海底捞月', skyEarth:'天地炮', springHorse:'拔簧马', crown:'平顶冠',
  stalemate:'困毙', palace:'闷宫', clamp:'夹车炮', bolt:'铁门栓',
  tiger:'侧面虎', fish:'钓鱼马', horseRook:'列马車', smother:'闷杀',
  mate:'绝杀', battery:'重炮', stagger:'双車错', horse:'马后炮', double:'双将', corner:'八角马', face:'对面笑',
} as const
export type Cue = keyof typeof words
// 同时匹配时按此顺序展示，保留其它命中供用户切换。
export const finishes = ['moon','stagger','skyEarth','springHorse','crown','stalemate','clamp','bolt','horseRook','tiger','fish','palace','smother','battery','horse','corner','double','face'] as const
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

// 无着时区分将死和困毙，认输、超时等终局不播放杀法。
export const isMate=(g?:Game)=>g?.end==='checkmate'||g?.end==='stalemate'
// 杀法可以只有语音。动画与片段独立，避免用没有视频的语音编号拼出无效地址。
const videos=new Set<Finish>(['stagger','battery','horse','corner','double','face'])
export const hasVideo=(id:Finish)=>videos.has(id)
export function mateScene(g:Game,view?:'live'|'review'|'trial'|'preview'):Finish[]|undefined{
  if(view==='preview'||!isMate(g))return
  if(view==='trial')return []
  const matches=findFinishes(g)
  // 无专属视频的主项只盖杀法名，不误播优先级更低的片段。
  return matches[0]&&!hasVideo(matches[0])?[matches[0]]:matches.filter(hasVideo)
}

// 只在引擎已确认将死后命名。移去配合子再试逃将，避免把远处的闲子算作杀法。
export function findFinishes(g:Game): Finish[] {
  if(g.end==='stalemate'&&g.winner&&!g.checked)return ['stalemate']
  if (g.end!=='checkmate' || !g.winner) return []
  const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
  const {attackers,simulate}=tacticalBoard(g)
  const visible=(p:Piece)=>!p.covered&&p.id!==(g as Partial<Variant>).action?.draw
  const checks=attackers(g.pieces,king.at,g.winner).filter(visible)
  if(!checks.length)return []
  const hits=new Set<Finish>()
  // 换到将帅视角，前方始终朝河。试移将帅后再查控制，原位不能继续挡車或当炮架。
  const home=king.side==='red'?9:0
  const front=king.at+(home===9?-9:9)
  const base=row(king.at)===home&&Math.abs(col(king.at)-4)<=1
  const center=col(king.at)===4
  const at=(to:number)=>g.pieces.find(p=>p.at===to)
  function guards(to:number) {
    const board=g.pieces.filter(p=>p.at!==to).map(p=>p.id===king.id?{...king,at:to}:p)
    return attackers(board,to,g.winner!).filter(visible)
  }
  // 末手落点在合成、翻暗子或炮击弹回时未必是刚走的棋子。
  const action=(g as Partial<Variant>).action
  const last=g.last
  const moved=last&&(!action||action.op==='walk')&&!at(last.from)?at(last.to):undefined
  if(last&&moved&&moved.side===g.winner&&visible(moved)){
    // 只认底线横走一步收官。刚进底线、早已停在底线的兵卒都不算。
    if(has(moved,'pawn')&&row(last.from)===home&&row(last.to)===home&&
       Math.abs(last.to-last.from)===1)hits.add('moon')

    // 把車放回原位，验证它确实挡住了这匹将军马。马不蹩腿时不能触发。
    if(has(moved,'rook')&&checks.some(p=>has(p,'horse')&&p.id!==moved.id)){
      const restored=g.pieces.map(p=>p.id===moved.id?{...p,at:last.from}:p)
      const prior=attackers(restored,king.at,moved.side)
      const released=checks.some(p=>{
        if(!has(p,'horse')||p.id===moved.id||prior.some(q=>q.id===p.id))return false
        const x=col(king.at)-col(p.at),y=row(king.at)-row(p.at)
        const leg=p.at+(Math.abs(x)===2?Math.sign(x):9*Math.sign(y))
        return Math.abs(x*y)===2&&last.from===leg
      })
      if(released&&(checks.includes(moved)||escapesWithout(moved)))hits.add('springHorse')
    }
  }

  // 炮要么隔一子将军，要么隔两子牵制守子。试撤守子后复查炮路，排除禁吃、定身及多余阻挡。
  function cannonLine(dx:number,dy:number){
    const [first,second,third]=ray(g.pieces,king.at,dx,dy)
    if(!first||!second||!visible(first)||!visible(second))return
    if(has(second,'cannon')&&checks.includes(second))return 'check'
    if(!third||!visible(third)||third.side!==g.winner||!has(third,'cannon'))return
    const blocker=[first,second].find(p=>p.side===king.side)
    if(blocker&&attackers(g.pieces.filter(p=>p!==blocker),king.at,third.side).some(p=>p.id===third.id))return 'pin'
  }
  const middle=base&&center?cannonLine(0,home===9?-1:1):undefined
  if(middle&&[-1,1].some(dx=>{
    const bottom=cannonLine(dx,0)
    return bottom&&(middle==='check'||bottom==='check')
  }))hits.add('skyEarth')

  // 花心是守方九宫正中。假设将帅吃掉占位子后再查根，避免把已经失去炮架的炮算作保护。
  const flower=at(home===9?76:13)
  const crowned=flower&&flower.side===g.winner&&visible(flower)&&(has(flower,'rook')||has(flower,'pawn'))&&
    guards(flower.at).length>0
  function straightRook(p:Piece,to:number){
    const dx=Math.sign(col(p.at)-col(to)),dy=Math.sign(row(p.at)-row(to))
    return has(p,'rook')&&(!dx||!dy)&&ray(g.pieces,to,dx,dy)[0]?.id===p.id
  }
  // 夹车炮的两条平行线可以互换。車将军时查双炮，重炮将军时查車。
  function sealsParallel(horizontal:boolean,need:'rook'|'battery') {
    return (horizontal?[9,-9]:[1,-1]).some(d=>{
      const to=king.at+d
      if(Math.abs(row(to)-home)>2||Math.abs(col(to)-4)>1||to<0||to>89||at(to))return false
      return guards(to).some(p=>{
        if(horizontal?row(p.at)!==row(to):col(p.at)!==col(to))return false
        if(need==='rook')return straightRook(p,to)
        if(!has(p,'cannon'))return false
        const [screen,gun]=ray(g.pieces,to,Math.sign(col(p.at)-col(to)),Math.sign(row(p.at)-row(to)))
        return gun?.id===p.id&&screen?.side===p.side&&visible(screen)&&has(screen,'cannon')
      })
    })
  }
  function rookMate(rook:Piece){
    if(!straightRook(rook,king.at))return
    if(sealsParallel(row(rook.at)===row(king.at),'battery'))hits.add('clamp')
    if(!base||row(rook.at)!==home)return
    // 中炮钉住门前的垫子。移开任一层后必须真能将军，不能只看中路有没有炮。
    if(center){
      if(at(front)?.side===king.side&&middle==='pin')hits.add('bolt')
      // 贴身車有马保护时，先认列马車。将帅试吃車后还要检查马腿。
      if(Math.abs(rook.at-king.at)===1&&guards(rook.at).some(p=>has(p,'horse')&&
        Math.abs(col(p.at)-col(rook.at))*Math.abs(row(p.at)-home)===2))hits.add('horseRook')
    }
    if(at(front)?.side===king.side)return
    for(const p of guards(front)){
      if(!has(p,'horse'))continue
      const dx=Math.abs(col(p.at)-col(front)),dy=Math.abs(row(p.at)-row(front))
      if(dx===1&&dy===2&&!center)hits.add('tiger')
      // 钓鱼马只认对方第三排的两个指定点，底线马即使封住同一逃位也不算。
      const fishPoint=home===0?p.at:89-p.at
      if(dx===2&&dy===1&&(fishPoint===20||fishPoint===24))hits.add('fish')
    }
  }
  if (checks.length>=2) hits.add('double')
  for (const piece of checks) {
    const x=col(piece.at)-col(king.at), y=row(piece.at)-row(king.at)
    if (has(piece,'cannon') && (!x||!y)) {
      const [screen,gun]=ray(g.pieces,king.at,Math.sign(x),Math.sign(y))
      if(crowned&&piece.id!==flower.id&&gun===piece&&screen&&visible(screen))hits.add('crown')
      if (screen&&visible(screen)&&screen.id!==piece.id && screen.side===g.winner) {
        if (has(screen,'cannon')) {
          hits.add('battery')
          if(sealsParallel(x!==0,'rook'))hits.add('clamp')
        }
        if (has(screen,'horse') && Math.abs(screen.at-king.at)===(x ? 2 : 18)) hits.add('horse')
      }
      // 炮借对方紧邻将帅的子将军，其余方向也被守方自己堵住。
      if(screen?.side===king.side&&visible(screen)&&Math.abs(screen.at-king.at)===(x?1:9)){
        const blocks=[-1,1,-9,9].map(d=>king.at+d)
          .filter(to=>to>=0&&to<90&&Math.abs(row(to)-home)<=2&&Math.abs(col(to)-4)<=1)
          .map(at).filter((p):p is Piece=>p?.side===king.side)
        if(blocks.length>=2&&blocks.every(visible))
          hits.add(blocks.every(p=>p.kind==='advisor')?'palace':'smother')
      }
    }
    if(has(piece,'rook'))rookMate(piece)
    if (has(piece,'rook') && (!x||!y) && g.pieces.some(p=>visible(p)&&has(p,'rook') && p.side===piece.side && p.id!==piece.id &&
      (x===0 ? Math.abs(col(p.at)-col(piece.at))===1 : Math.abs(row(p.at)-row(piece.at))===1) &&
      escapesWithout(p))) hits.add('stagger')
  }
  // 八角马与将帅在同一九宫的对角，最后将军的往往是另一子。
  if (cornerSquare(king.at) && g.pieces.some(p=>visible(p)&&p.side===g.winner && has(p,'horse') && !p.frozen && !p.muted &&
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

// 只看刚动的攻击子和被攻車。攻击子能被当场吃掉、車能脱身或兑車时不报。
// 不枚举同伴的反将、挡线、挪炮架或下一手技能，也不推演对方应将。
function trapsRook(g:Game, victim:Piece) {
  for(const {to,after} of rookMoves(g,victim)){
    if(g.pieces.some(p=>p.at===to&&p.side!==victim.side&&has(p,'rook')))return false
    const rook=after.pieces.find(p=>p.id===victim.id)
    if(rook&&!exposed(after,rook))return false
  }
  return true
}

// 捉双、串打和闪击都要求攻击子不会当场被吃。用合法试吃过滤牵制、将帅照面、定身等假攻击。
function canTakeActor(g:Game,actor:Piece) {
  const board=tacticalBoard(g)
  return board.attackers(g.pieces,actor.at,g.turn)
    .some(p=>board.captureInfo(g.pieces,p.at,actor.at) && !forbiddenCheck(g,p.at,actor.at))
}

// 揭面会把占位编号换成明子编号，合成会生成新编号。追溯本手之前的同方棋子，
// 避免把已有攻击误当作新形成的闪击、抽子、打死車或双攻。之后移动仍以当前编号为准。
function origins(before:Game,piece:Piece) {
  const existing=before.pieces.find(p=>p.id===piece.id)
  if (existing) return [existing]
  return before.pieces.filter(p=>p.side===piece.side && (p.id===piece.veilId || piece.sources?.includes(p.id)))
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
  const stationary=(g as Partial<Variant>).fx?.some(e=>e.kind==='mortar'||e.kind==='block'&&e.from!==undefined)
  const actor=g.pieces.find(p=>p.at===(stationary?step.from:step.to))
  const {attackers,captureInfo}=tacticalBoard(g)
  const action=(g as Partial<Variant>).action
  const source=before.pieces.find(p=>p.at===step.from)
  const moved=(!action||action.op==='walk')&&!(g as Partial<Variant>).fx?.some(e=>e.kind==='block'&&e.from!==undefined)
  const victim=moved?before.pieces.find(p=>p.at===step.to):undefined
  // 暗子和本手才翻面的子只作占位。真实吃子、将军和将死仍有基础提示。
  const known=(p:Piece)=>!p.covered&&p.id!==action?.draw
  const openingPiece=source??actor
  const capture=victim ? victim.covered||victim.side===before.turn?'take':has(victim,'rook') ? 'rook' : 'take' : undefined
  const check=g.checked ? previous?.checked && previous.turn===g.turn ? 'again' : 'check' : undefined
  if (capture) hits.add(capture)
  if (check) hits.add(check)
  // 破士、破象只描述落子前已经明置的防守子，不能用吃完才知道的身份命名。
  if (victim?.side===g.turn && !victim.covered) {
    if (victim.kind==='advisor') hits.add('advisor')
    if (victim.kind==='elephant') hits.add('elephant')
  }
  if (moved && openingPiece && !openingPiece.covered && ply===1 && before.turn==='red' && before.pieces.length===32) {
    if (openingPiece.kind==='horse' && ((step.from===82 && step.to===65) || (step.from===88 && step.to===69))) hits.add('knight')
    if (openingPiece.kind==='elephant' && [83,87].includes(step.from) && step.to===67) hits.add('bishop')
    if (openingPiece.kind==='cannon' && [64,70].includes(step.from) && step.to===67) hits.add('center')
    if (openingPiece.kind==='pawn' && [56,60].includes(step.from) && step.to===step.from-9) hits.add('fairy')
  }
  const mates=findFinishes(g)
  if (isMate(g)) {
    for (const id of mates) hits.add(id)
    if (!mates.length) hits.add('mate')
  } else if (!finished(g)) {
    let checking:Piece[]=[]
    let allowPin=false
    // 移开蹩腿子也能造成马将军。只认落子后唯一的将军子，不限本手移动的棋子。
    if (check) {
      const king=g.pieces.find(p=>p.side===g.turn && p.kind==='general')!
      checking=attackers(g.pieces,king.at,before.turn)
      // 只检查此刻的合法反吃。原有的送子将军和闪将中白送抽子者都不报抽子。
      allowPin=checking.some(known)&&!checking.some(p=>exposed(g,p))
      // 車将军时，将帅本身挡住了车线。只看其身后第一枚明子，不能跨过其他阻挡。
      if(allowPin)for(const rook of checking){
        if(!known(rook)||!has(rook,'rook'))continue
        const dx=Math.sign(col(king.at)-col(rook.at)),dy=Math.sign(row(king.at)-row(rook.at))
        if(dx&&dy)continue
        const line=ray(g.pieces,rook.at,dx,dy)
        if(line[0]!==king)continue
        const target=line[1]
        if(!target||target.side!==g.turn||!known(target)||!major(target)||target.shield||(target.lives??0)>1)continue
        const clear=g.pieces.filter(p=>p!==king&&p!==target).map(p=>p===rook?{...rook,at:target.at}:p)
        if(attackers(clear,target.at,g.turn).length)continue
        hits.add(has(target,'rook')?'pinRook':has(target,'horse')?'pinHorse':'pinCannon')
      }
      const horse=checking.length===1 ? checking[0] : undefined
      if (horse && known(horse) && has(horse,'horse') && Math.abs(row(king.at)-row(horse.at))*Math.abs(col(king.at)-col(horse.at))===2) {
        if (cornerSquare(horse.at)) hits.add('hook')
        if ([11,15,74,78].includes(horse.at)) hits.add('stable')
      }
    }
    const targets=g.pieces.filter(p=>known(p) && p.side===g.turn && major(p))
    const priorActors=actor?origins(before,actor):[]
    const priorBoard=tacticalBoard(before)
    // X、Y 都是走前走后未动的敌方車马炮。逐对比较，防止原有攻击重复播报。
    const safeActor=actor?.side===before.turn && known(actor) && !canTakeActor(g,actor)
    if(safeActor)for (const [i,x] of targets.entries()) {
      for (const y of targets.slice(i+1)) {
        const cue=pairCue(g,actor,x,y)
        if (cue && !priorActors.some(old=>pairCue(before,old,x,y)===cue)) hits.add(cue)
      }
    }
    // 闪击只计新出现的单向攻击。解将后恢复的旧攻击线不计。目标或同伴能当场吃掉攻击子，也排除该路。
    const newAttackers=new Set<number>()
    for (const target of targets) {
      const existed=before.pieces.some(p=>p.id===target.id)
      // 用走后同一套限制核对走前棋位，排除禁炮打马到期时自动恢复的炮线。
      const previousLines=existed ? attackers(before.pieces,target.at,before.turn) : []
      // 闪将时，让开将军线路的兵卒也可以抽子。只按本手新形成的合法威胁判定。
      let pin=false, rookThreat=false
      for (const a of attackers(g.pieces,target.at,before.turn)) {
        if(!known(a))continue
        const info=captureInfo(g.pieces,a.at,target.at)
        if (!info) continue
        const old=origins(before,a)
        if (existed && old.some(p=>priorBoard.captureInfo(before.pieces,p.at,target.at))) continue
        if (allowPin && !exposed(g,a) && canWinTarget(g,a,target,info,checking)) pin=true
        if (!check && moved && a===actor && safeActor && has(target,'rook') && (!info.replies.length || tradesUp(a,target))) rookThreat=true
        if (a.kind!=='general' && !old.some(p=>previousLines.includes(p)) &&
            !canTakeActor(g,a)) newAttackers.add(a.id)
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
