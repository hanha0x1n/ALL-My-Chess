// 创造与揭棋的纯规则。暗子由本机或房间按局预设，公开棋谱只记录已经揭开的身份。
// 走法、技能、合成均生成一个新快照。网页、Worker 和房间裁判共享入口。
import {carryDeal,dealOf,setDeal,restoreOldDeal,type Deal} from './veil.ts'
import {opening, type Piece, type Side} from './pieces.ts'
import {start, move, labels, type Game} from './game.ts'
import {parseFen,fromFen} from './positionCode.ts'
import {isPosition} from './coordinates.ts'
import {opposite,type Step} from './rules/movement.ts'
import {drawLimit,repetition,countedPlies} from './rules/adjudication.ts'

import {boardOf,checked,combination,combos,homeAllowed,horseBanPlies,path,revivalPoint,row} from './variantMoves.ts'
import {cast,guarded,hit,mergedLoan,detonate,resolveEffects,type Effect} from './variantSkills.ts'
import {checkKey,goalOutcome,goals,type Goal} from './variantGoals.ts'
export {boardOf,checked,combination,combos,path,revivalPoint}
export const groups=[
  {title:'规则',icon:'律',items:[
    ['advisor','士可过河','解除九宫限制，可与八方士叠加'],
    ['pawn','自由兵卒','兵卒全盘可前后左右走一步'],
    ['general','将帅出宫','将帅直走一步，仍不能照面'],
    ['elephant','飞象过河','解除河界限制，默认仍受象眼限制'],
    ['freeHorse','马不蹩腿','马步不再受马腿阻挡，借马也适用'],
    ['freeEye','象不塞眼','斜走两格时可以越过象眼的棋子'],
    ['mortar','迫击炮','隔子吃后留在原位，随后 5 回合禁吃子，可以移动'],
    ['eight','八方士','士、仕可向周围八方向走一步，不能出九宫'],
    ['diagonal','长斜象','象、相沿斜线走任意格，可过河，遇子不能穿越'],
    ['step','象直行','象、相额外可向上下左右走一格'],
    ['openingHorse','开局禁炮打马','前 5 回合（双方各走 5 次）禁止炮打马，第 11 手起解除'],
    ['blast','炮吃炮座','隔子吃时一并吃掉炮座，不能以将帅作炮座']]},
  {title:'技能',icon:'术',items:[
    ['borrow','借马','走前或走后施放，两回合内可借马步一次，只能走空点，可将军'],
    ['borrowRook','借車','走前或走后施放，两回合内可借車步一次，只能走空点，可将军'],
    ['freeze','定身','禁止一枚敌子行动三个敌方回合'],
    ['mute','禁吃','一枚敌子三个回合内只能走空点'],
    ['shield','护盾','己方一子三回合内抵挡一次吃子，攻击者退回原位'],
    ['bomb','自爆','对方第 5 次行棋后炸毁自身及周围八格，提前阵亡则取消'],
    ['cupid','丘比特之箭','依次点选 A 和 B。A 有三条命，无法吃子，B 阵亡时 A 也阵亡'],
    ['revive','复活','尽量在安全位置复活一枚已阵亡棋子，大子复活会被定身'],
    ['clean','净化','移除一枚己方棋子的负面效果，并提供一回合护盾']]},
  {title:'合成',icon:'合',items:[
    ['rh','車马','直线行車，也可以走马步'],
    ['rc','車炮','直线行車，也可以隔子吃'],
    ['hc','马炮','兼具马与炮的走法'],
    ['aa','双士','可在己方九宫的中心和四个角之间任意跳。开启士可过河或八方士后，也能按相应走法移动'],
    ['ae','士象','兼具士象走法，可过河，默认仍受象眼限制'],
    ['ha','士马','兼具士与马的走法'],
    ['ce','象炮','兼具象与炮的走法']]}
] as const
export type Flag=typeof groups[number]['items'][number][0]
export type Skill=typeof groups[1]['items'][number][0]
export const isSkill=(op:string):op is Skill=>groups[1].items.some(([k])=>k===op)
// legacyTiming 只在读取旧记录时恢复，validateSetup 会丢弃外部传入的标记。
export type Setup={legacyTiming?:true;flags:Flag[]; veil:'none'|'camp'|'mixed'; goal:Goal; pairs:Step[]}
export const blank=():Setup=>({flags:[],veil:'none',goal:'normal',pairs:[]})
export const creationDefaults=():Setup=>({...blank(),flags:['openingHorse']})
export const special=(s:Setup)=>!!(s.flags.length||s.veil!=='none'||s.goal!=='normal'||s.pairs.length)
export const names=Object.fromEntries(groups.flatMap(g=>g.items.map(([key,label])=>[key,label]))) as Record<Flag,string>
export function summary(s:Setup){
  return [s.veil==='camp'?'阵营揭棋':s.veil==='mixed'?'纯揭棋':'',...s.flags.map(k=>names[k]),
    s.pairs.length?'阵前合成 × '+s.pairs.length:'',s.goal==='normal'?'':goals[s.goal]].filter(Boolean).join(' · ')||'普通规则'
}
export function validateSetup(s:Setup):Setup{
  if(!s || !Array.isArray(s.flags)||s.flags.length>Object.keys(names).length||new Set(s.flags).size!==s.flags.length||
    s.flags.some(k=>typeof k!=='string'||!Object.hasOwn(names,k))||
    !['none','camp','mixed'].includes(s.veil)||typeof s.goal!=='string'||!Object.hasOwn(goals,s.goal)||
    !Array.isArray(s.pairs)||s.pairs.length>6||s.pairs.some(p=>!isPosition(p?.from)||!isPosition(p?.to)))throw Error('玩法配置无效')
  if(s.veil!=='none'&&s.pairs.length)throw Error('暗子身份尚未确定，不能阵前合成')
  return {flags:[...s.flags],veil:s.veil,goal:s.goal,pairs:s.pairs.map(({from,to})=>({from,to}))}
}
export type Op='walk'|'merge'|'open'
export type Cast=Step & {op:Skill;id?:number}
export type Play=Step & {op:Op;before?:Cast;skill?:Cast;draw?:number;taken?:number;base?:number;burstLosses?:{at:number;id:number}[]}
type Stats={merges:number;used:Skill[];score:number;checks:string[]}
export interface Variant extends Game{
  rules:Setup
  pool:Piece[]
  previousChecks?:string[]
  varying?:boolean
  grave:Piece[]
  fx:Effect[]
  stats:Record<Side,Stats>
  ply:number // 已完成的手数。阵前合成与施放技能不占手，吃子只清零 quiet。
  quiet:number
  prepared?:Cast // 行棋前选好的技能，仅存在于当前手的临时局面
  action?:Play
  note?:string
}
export type Launch={untimed?:boolean;setup:Setup;fen?:string;preset:number;black:boolean;level?:number}
// 合成只接受两枚原子。落点保留第二枚的原位，记录来源，给成品独立编号。
function join(g:Variant,a:Piece,b:Piece,pre:boolean){
  const key=combination(a,b)
  if(!key||!g.rules.flags.includes(key)||g.stats[a.side].merges>=3||pre&&b.kind==='cannon')return
  const product:Piece={...b,id:200+(a.side==='black'?10:0)+g.stats[a.side].merges,extra:a.kind,name:combos[key],
    loan:mergedLoan(a,b),checkAs:undefined,shield:a.shield??b.shield,bomb:a.bomb??b.bomb,bond:a.bond??b.bond,lives:a.lives??b.lives,sources:[a.id,b.id]}
  return [...g.pieces.filter(p=>p!==a&&p!==b),product]
}
// 沿用裁判的同形标准，让人机也能检查回头着。
export function variantKey(g:Variant){
  const pieces=g.pieces.map(p=>[p.at,p.side,p.kind,p.extra,p.covered,p.frozen,p.muted,p.shield,p.lives,p.bond,p.bomb,p.loan?.kind,p.loan?.turns,p.checkAs].join(':')).sort()
  // 禁令到期前后可行着法不同，不能把两段棋形合计为重复。
  const restricted=g.ply<horseBanPlies(g.rules)&&g.rules.flags.includes('openingHorse')
  return JSON.stringify([g.turn,pieces,g.stats,restricted])
}
export function begin(input:Setup,fen?:string,deal?:Deal|null):Variant{
  const rules=validateSetup(input)
  if(fen!==undefined&&rules.veil!=='none')throw Error('揭棋使用完整开局，不能载入明棋局面')
  const base=fen===undefined?start():special(rules)?parseFen(fen):fromFen(fen)
  const stats=():Stats=>({merges:0,score:0,used:[],checks:[]})
  const g:Variant={...base,rules,stats:{red:stats(),black:stats()},ply:0,quiet:0,pool:[],grave:[],fx:[]}
  for(const side of ['red','black'] as const){
    const own=g.pieces.filter(p=>p.side===side)
    if(!own.some(p=>p.kind==='general'))throw Error('需要红帅与黑将')
    for(const p of own){
      const n=side==='red'?89-p.at:p.at
      if(!homeAllowed(p,p.at,rules))throw Error(p.name+'的位置不符合当前规则')
      if(p.kind==='pawn'&&!rules.flags.includes('pawn')&&row(n)<5&&(row(n)<3||n%9%2!==0||own.some(q=>q.kind==='pawn'&&q!==p&&q.at%9===p.at%9&&row(side==='red'?89-q.at:q.at)<5)))throw Error('此兵位需要自由兵卒')
    }
  }
  for(const pair of rules.pairs){
    const a=g.pieces.find(p=>p.at===pair.from),b=g.pieces.find(p=>p.at===pair.to)
    const pieces=a&&b&&join(g,a,b,true)
    if(!a||!pieces)throw Error('阵前合成须两子都在己方半场，且不能留在炮位')
    g.pieces=pieces;g.stats[a.side].merges++
  }
  if(rules.veil!=='none'){
    g.pool=opening().filter(p=>p.kind!=='general')
    g.pieces=g.pieces.map((p):Piece=>p.kind==='general'?p:{...p,id:100+p.at,covered:true})
  }
  setDeal(g,deal)
  if(checked(g.pieces,opposite(g.turn),rules))throw Error('将帅不能照面，非行棋方不能正被将军')
  g.checked=checked(g.pieces,g.turn,rules)
  if(g.end||!actions(g).next().value)throw Error('初始局面没有可用行动')
  return g
}

// 一手只接受一种操作。回放仅能使用当手已经公开的暗子编号，房间不能指定揭子结果。
type Resolution='live'|'replay'
export function previewAction(g:Variant,a:Play){return transition(g,a)}

// 只在宿主检查最终候选。公开局面允许的走法，揭出对方棋子后可能送将。
export function legalSuggestion(game:Variant,play?:Play):Play|undefined{
  return play&&previewAction(game,play)?play:actions(game).next().value
}
function transition(g:Variant,a:Play,mode?:Resolution,allowCycle=false):Variant|undefined{
  if(g.end||!a||!isPosition(a.from)||!isPosition(a.to)||a.before!==undefined||a.skill!==undefined)return
  const {op,from,to}=a,side=g.turn,enemy=opposite(side),rules=g.rules
  const board=boardOf(g.pieces),p=board[from],target=board[to]
  const action:Play={op,from,to}
  if(g.prepared)action.before=g.prepared
  const fx:Effect[]=[],dead:Piece[]=[]
  const stats={...g.stats[side]}
  let grave=g.grave,pool=g.pool,pieces:Piece[],note:string,taken:Piece|undefined,base:Piece|undefined
  if(op==='open'){
    if(mode!=='replay'||from!==to||!p?.covered||rules.veil==='none'||rules.veil==='camp'&&p.side!==side||g.checked)return
    pieces=g.pieces;note='揭子'
  }else{
    if(!p||p.side!==side||p.frozen)return
    if(op==='merge'){
      const joined=target&&join(g,p,target,false)
      if(!joined)return
      pieces=joined;stats.merges++;note='合成'+joined.at(-1)!.name
    }else if(op==='walk'){
      if(target&&(target.kind==='general'||target.side===side&&!target.covered))return
      const screen=path(p,to,board,rules,g.ply)
      if(screen===undefined)return
      note=p.name+' '+from+' → '+to
      if(target&&guarded(target)){
        // 护盾或额外生命先结算。本手已消耗，攻击者退回，炮座不受波及。
        pieces=g.pieces.map(q=>q===target?hit(q):q)
        fx.push({kind:'block',at:to,from})
        note+=target.shield?' · 护盾抵挡':' · 抵挡，剩 '+(target.lives!-1)+' 命'
      }else{
        taken=target
        const mortar=screen>=0&&rules.flags.includes('mortar')
        if(mortar)fx.push({kind:'mortar',at:to,from})
        const seat=screen>=0&&rules.flags.includes('blast')?board[screen]:undefined
        if(seat&&guarded(seat))fx.push({kind:'block',at:seat.at})
        else base=seat
        pieces=g.pieces.filter(q=>q!==target&&q!==base).map(q=>
          q===seat?hit(q):q===p&&!mortar?{...q,at:to}:q)
      }
    }else return
  }
  // 先按走子方的占位验将，纯揭棋揭面不合法时不能重新抽签。
  if(p?.covered&&checked(pieces,side,rules))return
  function pick(slot:Piece,field:'draw'|'taken'|'base'|'burst',canUse?:(q:Piece)=>boolean){
    const fixed=dealOf(g)?.[slot.at]
    const loss=field==='burst'?a.burstLosses?.[action.burstLosses?.length??0]:undefined
    if(mode==='replay'&&field==='burst'&&loss?.at!==slot.at)return
    const id=mode==='replay'?(field==='burst'?loss?.id:a[field]):fixed
    if(fixed!==undefined&&fixed!==id)return
    const chosen=pool.find(q=>q.id===id&&(rules.veil==='mixed'||slot.side===q.side)&&(!canUse||canUse(q)))
    if(!chosen)return
    if(field==='burst'){
      action.burstLosses??=[]
      action.burstLosses.push({at:slot.at,id:chosen.id})
    }else action[field]=chosen.id
    pool=pool.filter(q=>q.id!==chosen.id)
    return chosen
  }
  if(p?.covered){
    // 回弹或原地炮击时，攻击者仍在起点。按暗子编号在真实落位揭面，不能覆盖目标。
    const reveal=(face:Piece)=>pieces.map(x=>x.id===p.id?{...face,at:x.at,veilId:p.id}:x)
    const safe=(q:Piece)=>q.side===side||!checked(reveal(q),side,rules)
    if(mode){
      const face=pick(p,'draw',safe)
      if(!face)return
      pieces=reveal(face)
      note=(op==='open'?'':note+' · ')+'揭出'+labels[face.side]+face.name
    }else if(rules.veil==='mixed'){
      const fixed=dealOf(g)?.[p.at]
      if(!pool.some(q=>(fixed===undefined||q.id===fixed)&&safe(q)))return
    }
  }
  if(taken?.covered&&mode){
    taken=pick(taken,'taken')
    if(!taken)return
  }
  if(base?.covered&&mode){
    base=pick(base,'base')
    if(!base)return
  }
  if(mode==='replay'&&(a.draw!==action.draw||a.taken!==action.taken||a.base!==action.base))return
  for(const q of [taken,base]){
    if(!q)continue
    dead.push(q)
    note+=(q===base?' · 炮座':' · ')+(q.side===side?'误伤':'吃')+q.name
  }
  pieces=resolveEffects(pieces,side,dead,fx,op==='walk'?p?.id:undefined,rules.legacyTiming)
  // 在本手效果倒计时之后施加。护盾挡住的炮击没有吃子，不触发禁吃。
  if(fx.some(e=>e.kind==='mortar')){
    pieces=pieces.map(q=>q.at===from?{...q,muted:5}:q)
  }
  // 自爆也会炸掉尚未翻面的棋子。只在正式结算和回放时公开这些已阵亡的身份。
  if(mode){
    for(const [i,slot] of dead.entries()){
      if(!slot.covered)continue
      const face=pick(slot,'burst')
      if(!face)return
      dead[i]=face
    }
    if(mode==='replay'&&a.burstLosses?.length!==action.burstLosses?.length)return
  }
  if(g.prepared)note=names[g.prepared.op]+' · '+note
  if(fx.some(e=>e.kind==='burst'))note+=' · 自爆'
  if(fx.some(e=>e.kind==='loss'))note+=' · 殉情'
  const kingLost=dead.some(q=>q.kind==='general')
  if(!kingLost&&checked(pieces,side,rules))return
  // 应将必须先避开对手借步形成的将军，验完再清除那条临时攻击线。
  if(pieces.some(q=>q.side===enemy&&q.checkAs))
    pieces=pieces.map(q=>q.side===enemy&&q.checkAs?{...q,checkAs:undefined}:q)
  const check=!kingLost&&checked(pieces,enemy,rules)
  if(!allowCycle&&check&&g.mustVary===side)return
  let otherStats=g.stats[enemy]
  if(dead.length){
    // 现在炸弹在对手落子后引爆，炸掉的敌子仍归施放方，自毁和误伤不加分。
    const split=rules.legacyTiming?undefined:fx.find(e=>e.kind==='burst')?.firstLoss
    stats.score+=dead.filter((q,i)=>i<(split??dead.length)&&q.side===enemy&&q.kind!=='general').length
    if(split!==undefined){
      const count=dead.slice(split).filter(q=>q.side===side&&q.kind!=='general').length
      otherStats={...otherStats,score:otherStats.score+count}
    }
    grave=[...grave,...dead.filter(q=>q.kind!=='general'&&!q.covered)]
  }
  if(rules.goal==='checks'){
    const stamp=check?checkKey(pieces):''
    if(check&&!allowCycle&&stats.checks.includes(stamp))return
    stats.checks=check?[...stats.checks,stamp]:[]
  }
  return {pieces,turn:enemy,rules,pool,grave,fx,varying:g.mustVary===side,previousChecks:g.stats[side].checks,stats:{...g.stats,[side]:stats,[enemy]:otherStats},note:labels[side]+note,
    action,capturedId:taken?.id,last:{from,to},checked:check,ply:g.ply+1,quiet:dead.length?0:g.quiet+1}
}
// 预警只模拟原地爆炸。实际行棋时仍按走后的棋位重新验将，允许移开炸弹、挡线或移将。
export function blastWarning(g:Variant){
  if(g.end)return ''
  const warnings:string[]=[]
  for(const p of g.pieces){
    if(!p.bomb)continue
    const trigger=g.rules.legacyTiming?p.side:opposite(p.side)
    const after=detonate(g.pieces,[p])
    const risks:string[]=[]
    for(const side of ['red','black'] as const){
      if(!after.some(q=>q.kind==='general'&&q.side===side))risks.push(labels[side]+'将帅会被炸掉')
      else if(!checked(g.pieces,side,g.rules)&&checked(after,side,g.rules))risks.push(labels[side]+'会被将')
    }
    const when=p.bomb===1?(trigger===g.turn?'本手':'下次行棋')+'结束后':'再走 '+p.bomb+' 回合后'
    if(risks.length||p.bomb===1)warnings.push(labels[p.side]+p.name+'（位置 '+p.at+'）将在'+labels[trigger]+when+'自爆'+
      (risks.length?'，按当前局面'+risks.join('、')+'，请提前防范':''))
  }
  return warnings.join('。')
}
export function repeatCheck(g:Variant,a:Play){
  if(g.rules.goal!=='checks'&&g.mustVary!==g.turn)return false
  const n=transition(g,a,undefined,true)
  return !!n?.checked&&(g.mustVary===g.turn||g.stats[g.turn].checks.includes(checkKey(n.pieces)))
}

// 棋盘只枚举行棋和合成。行棋前的借步已计入当前棋子的走法。
export function* actions(g:Variant,only?:Op,at?:number):Generator<Play>{
  for(const option of candidates(g,only,at))yield option.action
}
// 同时返回试走快照。搜索直接使用它，避免对同一候选重复验将和结算技能。
export function* candidates(g:Variant,only?:Op,at?:number){
  if(g.end)return
  const merging=(!only||only==='merge')&&g.rules.flags.some(k=>Object.hasOwn(combos,k))
  const b=boardOf(g.pieces)
  for(const p of g.pieces){
    if(p.side!==g.turn||p.frozen||at!==undefined&&at!==p.at)continue
    const from=p.at
    if(!only||only==='walk'){
      for(let to=0;to<90;to++){
        if(path(p,to,b,g.rules,g.ply)===undefined)continue
        const a={op:'walk' as const,from,to}
        const next=transition(g,a)
        if(next)yield {action:a,next}
      }
    }
    if(merging)for(const q of g.pieces){
      if(!combination(p,q))continue
      const a={op:'merge' as const,from,to:q.at}
      const next=transition(g,a)
      if(next)yield {action:a,next}
    }
  }
}

export const skillWindow=5000
export const isLoan=(op:Skill)=>op==='borrow'||op==='borrowRook'
export type SkillPhase='before'|'after'
export interface SkillWindow{phase:SkillPhase;until?:number}

// 走前施法不改上手快照，真正落子时才合并到本手。不能借步封死己方唯一的应将。
export function beforeSkill(g:Variant,a:Cast):Variant|undefined{
  if(g.end||g.prepared||!a||!isLoan(a.op)||!g.rules.flags.includes(a.op)||
    !isPosition(a.from)||a.from!==a.to||a.id!==undefined)return
  const side=g.turn,stats=g.stats[side]
  if(stats.used.includes(a.op))return
  const result=cast(g,a,[])
  if(!result)return
  const n:Variant={...g,pieces:result.pieces,prepared:{op:a.op,from:a.from,to:a.to},
    stats:{...g.stats,[side]:{...stats,used:[...stats.used,a.op]}}}
  carryDeal(g,n)
  if(!actions(n).next().done)return n
}
export function* beforeChoices(g:Variant):Generator<Cast>{
  if(g.end||g.prepared)return
  for(const op of ['borrow','borrowRook'] as const){
    if(!g.rules.flags.includes(op)||g.stats[g.turn].used.includes(op))continue
    for(const p of g.pieces){
      if(p.side!==g.turn)continue
      const choice={op,from:p.at,to:p.at}
      if(beforeSkill(g,choice))yield choice
    }
  }
}
export function* casts(g:Variant,only?:Skill):Generator<Cast>{
  if(g.end||g.prepared||!g.action||g.action.before||g.action.skill)return
  const side=opposite(g.turn),view={...g,turn:side}
  for(const [op] of groups[1].items){
    if(only&&op!==only||!g.rules.flags.includes(op)||g.stats[side].used.includes(op))continue
    if(op==='revive'){
      for(const q of g.grave){
        if(q.side!==side)continue
        const to=revivalPoint(view,q)
        if(to!==undefined)yield {op,from:to,to,id:q.id}
      }
      continue
    }
    for(const p of g.pieces){
      if(p.covered||(op==='freeze'||op==='mute')!==(p.side!==side))continue
      const from=p.at
      if(op==='cupid'){
        for(const b of g.pieces){
          const a={op,from,to:b.at}
          if(cast(view,a,[]))yield a
        }
      }else{
        const a={op,from,to:from}
        if(cast(view,a,[]))yield a
      }
    }
  }
}
export function canCast(g:Variant){return !casts(g).next().done}
export function openWindow(g:Variant,phase:SkillPhase,now:number,manual:boolean):SkillWindow|undefined{
  if(phase==='before'?beforeChoices(g).next().done:!canCast(g))return
  return {phase,until:manual?undefined:now+skillWindow}
}

// 基础着法已通过将帅安全、终局和连将核验。技能覆盖同一帧，不能累计第二次将军或多扣一步。
export function afterSkill(g:Variant,a:Cast):Variant|undefined{
  if(!g.action||g.prepared||g.action.before||g.action.skill||g.end||!a||!isSkill(a.op)||!g.rules.flags.includes(a.op)||
    !isPosition(a.from)||!isPosition(a.to)||a.op!=='revive'&&a.id!==undefined)return
  const side=opposite(g.turn),stats=g.stats[side]
  if(stats.used.includes(a.op))return
  const fx:Effect[]=[]
  const result=cast({...g,turn:side},a,fx)
  if(!result||checked(result.pieces,side,g.rules))return
  const checkedNow=checked(result.pieces,g.turn,g.rules)
  if(checkedNow&&g.varying)return
  const checks=[...g.previousChecks??[]]
  if(g.rules.goal==='checks'){
    if(checkedNow){
      const stamp=checkKey(result.pieces)
      if(checks.includes(stamp))return
      checks.push(stamp)
    }else checks.length=0
  }
  const skill:Cast={op:a.op,from:a.from,to:a.to}
  if(a.op==='revive')skill.id=a.id
  const n:Variant={...g,pieces:result.pieces,grave:result.grave,checked:checkedNow,fx:[...g.fx,...fx],
    note:g.note+' · '+names[a.op]+' '+result.name,action:{...g.action,skill},
    stats:{...g.stats,[side]:{...stats,used:[...stats.used,a.op],checks}}}
  if(n.trail?.length)n.trail=[...n.trail.slice(0,-1),{...n.trail.at(-1)!,check:checkedNow}]
  carryDeal(g,n)
  settle(n)
  return n
}
function settle(n:Variant){
  const result=goalOutcome(n)
  if(result&&n.pieces.filter(p=>p.kind==='general').length<2){
    n.end='goal';n.winner=result.winner
  }else if(n.checked&&actions(n).next().done){
    n.end='checkmate';n.winner=opposite(n.turn)
  }else if(result){
    n.end='goal';n.winner=result.winner
  }else if(!n.checked&&actions(n).next().done){
    n.end='stalemate';n.winner=opposite(n.turn)
  }
}
// 外部请求不允许指定揭子结果；只在回放已记录事件时使用 draw。
export function advance(g:Variant,a:Play,replay=false):Variant|undefined{
  if(!a)return
  if(!special(g.rules)){
    if(a.op!=='walk')return
    const normal=move(g,a.from,a.to)
    return normal&&{...normal,action:a,rules:g.rules,pool:[],stats:g.stats,fx:[],grave:[],ply:g.ply+1,quiet:normal.trail?.length??0}
  }
  if(!replay&&[a.draw,a.taken,a.base,a.burstLosses].some(x=>x!==undefined))return
  if(a.burstLosses!==undefined&&!Array.isArray(a.burstLosses))return
  if(a.before!==undefined){
    if(!replay||a.skill!==undefined)return
    const prepared=beforeSkill(g,a.before)
    if(!prepared)return
    g=prepared
  }
  if(a.skill!==undefined&&!replay)return
  const n=transition(g,{...a,before:undefined,skill:undefined},replay?'replay':'live')
  if(!n)return
  carryDeal(g,n)
  settle(n)
  // 同形不等于和棋。复用普通模式的循环责任判定，变体不套用普通棋的长捉规则。
  n.trail=n.quiet?[...(g.trail??[]),{before:variantKey(g),side:g.turn,check:!!n.checked,chased:[]}]:[]
  if(!n.end){
    const cycle=repetition(n.trail,variantKey(n))
    if(cycle?.end)n.end=cycle.end
    else if(countedPlies(n.trail)>=drawLimit)n.end='no-capture'
    else if(cycle?.mustVary||g.mustVary===n.turn)n.mustVary=cycle?.mustVary??n.turn
  }
  return a.skill===undefined?n:afterSkill(n,a.skill)
}
// null 为联机公开棋谱，不创建实战底牌。缺少底牌的旧本地记录按已经发生的事件迁移。
export function variantReplay(s:Setup,fen:string|undefined,list:Play[],deal?:Deal|null,legacy=false){
  const history=[begin(s,fen,deal??null)]
  if(legacy)history[0]!.rules.legacyTiming=true
  for(const a of list){
    const next=advance(history.at(-1)!,a,true)
    if(!next)throw Error('记录中有非法操作')
    history.push(next)
  }
  if(deal===undefined)restoreOldDeal(history)
  return history
}
export function plays(history:Game[]){
  return history.slice(1).map(g=>(g as Variant).action!)
}
