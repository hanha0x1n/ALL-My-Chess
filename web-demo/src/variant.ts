// 创造与揭棋的纯规则。局面保存公开信息，暗子没有预分配的身份；揭开时从剩余池分配。
// 走法、技能、合成均生成一个新快照。网页、Worker 和房间裁判共享入口。
import {opening, type Piece, type Side, type PieceKind} from './pieces.ts'
import {start, move, labels, type Game} from './game.ts'
import {parseFen,fromFen} from './positionCode.ts'
import {isPosition} from './coordinates.ts'
import {reaches,opposite,type Step} from './rules/movement.ts'
import {drawLimit} from './rules/adjudication.ts'

export const groups=[
  {title:'持续规则',icon:'律',items:[
    ['advisor','士可过河','士、仕斜走一步，解除九宫限制'],
    ['pawn','自由兵卒','兵卒全盘可前后左右走一步'],
    ['general','将帅出宫','将帅直走一步，仍不能照面'],
    ['elephant','飞象过河','象相可跨河，仍受象眼限制']]},
  {title:'技能',icon:'术',items:[
    ['borrow','借马','本手额外获得马步，不能蹩腿'],
    ['freeze','定身','禁止一枚敌子行动三个敌方回合'],
    ['mute','禁吃','敌子三回合内只能走空点']]},
  {title:'合成与吃法',icon:'合',items:[
    ['rh','車马','直线行車，也可以走马步'],
    ['rc','車炮','直线行車，也可以隔子吃'],
    ['hc','马炮','兼具马与炮的走法'],
    ['blast','连吃炮座','隔子吃时一并移除炮座，不能以将帅作炮座']]}
] as const
export type Flag=typeof groups[number]['items'][number][0]
export type Skill='borrow'|'freeze'|'mute'
export type Setup={flags:Flag[]; veil:'none'|'camp'|'mixed'; goal:'normal'|'first'|'three'; pairs:Step[]}
export const blank=():Setup=>({flags:[],veil:'none',goal:'normal',pairs:[]})
export const special=(s:Setup)=>!!(s.flags.length||s.veil!=='none'||s.goal!=='normal'||s.pairs.length)
export const names=Object.fromEntries(groups.flatMap(g=>g.items.map(([key,label])=>[key,label]))) as Record<Flag,string>
export function summary(s:Setup){
  return [s.veil==='camp'?'阵营揭棋':s.veil==='mixed'?'纯揭棋':'',...s.flags.map(k=>names[k]),
    s.pairs.length?'阵前合成 × '+s.pairs.length:'',s.goal==='first'?'首吃获胜':s.goal==='three'?'先吃三子':''].filter(Boolean).join(' · ')||'普通规则'
}
export function validateSetup(s:Setup):Setup{
  if(!s || !Array.isArray(s.flags)||s.flags.length>11||new Set(s.flags).size!==s.flags.length||
    s.flags.some(k=>typeof k!=='string'||!Object.hasOwn(names,k))||
    !['none','camp','mixed'].includes(s.veil)||!['normal','first','three'].includes(s.goal)||
    !Array.isArray(s.pairs)||s.pairs.length>6||s.pairs.some(p=>!isPosition(p?.from)||!isPosition(p?.to)))throw Error('玩法配置无效')
  if(s.veil!=='none'&&s.pairs.length)throw Error('暗子身份尚未确定，不能阵前合成')
  return {flags:[...s.flags],veil:s.veil,goal:s.goal,pairs:s.pairs.map(({from,to})=>({from,to}))}
}
export type Op='walk'|'merge'|'open'|Skill
export type Play=Step & {op:Op;draw?:number}
type Stats={merges:number;used:Skill[];score:number}
export interface Variant extends Game{
  rules:Setup
  pool:Piece[]
  stats:Record<Side,Stats>
  quiet:number
  action?:Play
  note?:string
  keys:string[]
}
export type Launch={setup:Setup;fen?:string;preset:number;black:boolean;level?:number}
const kindOrder:PieceKind[]=['rook','horse','cannon']
const combos={rh:'車马',rc:'車炮',hc:'马炮'} as const
export function combination(a:Piece,b:Piece){
  if(a.id===b.id||a.side!==b.side||[a,b].some(p=>p.covered||p.extra||p.frozen||p.muted))return
  const [x,y]=[a.kind,b.kind].map(k=>kindOrder.indexOf(k)).sort()
  return x===0&&y===1?'rh':x===0&&y===2?'rc':x===1&&y===2?'hc':undefined
}
// 合成只接受两枚原子。落点保留第二枚的原位，记录来源，给成品独立编号。
function join(g:Variant,a:Piece,b:Piece,pre:boolean){
  const key=combination(a,b)
  if(!key||!g.rules.flags.includes(key)||g.stats[a.side].merges>=3||pre&&b.kind==='cannon')return
  const product:Piece={...b,id:200+(a.side==='black'?10:0)+g.stats[a.side].merges,extra:a.kind,name:combos[key],sources:[a.id,b.id]}
  return [...g.pieces.filter(p=>p!==a&&p!==b),product]
}
const boardOf=(pieces:Piece[])=>{
  const board=Array<Piece|undefined>(90)
  for(const p of pieces)board[p.at]=p
  return board
}
const row=(n:number)=>Math.floor(n/9)
function reach(p:Piece,k:PieceKind,to:number,b:ReturnType<typeof boardOf>,rules:Setup){
  const dx=Math.abs(p.at%9-to%9),dy=Math.abs(row(p.at)-row(to))
  if(k==='pawn'&&rules.flags.includes('pawn'))return dx+dy===1
  if(k==='general'&&rules.flags.includes('general')&&dx+dy===1)return true
  if(k==='advisor'&&(rules.veil!=='none'||rules.flags.includes('advisor')))return dx===1&&dy===1
  if(k==='elephant'&&(rules.veil!=='none'||rules.flags.includes('elephant')))return dx===2&&dy===2&&!b[(p.at+to)/2]
  return reaches(b,p.kind===k?p:{...p,kind:k},to)
}
// 返回炮座或 -1（普通走法）。同一格有多条路径时优先普通走法。
function path(p:Piece,to:number,b:ReturnType<typeof boardOf>,s:Setup,horse=false){
  if(p.at===to||p.covered||p.frozen||p.muted&&b[to])return
  if(horse)return reach(p,'horse',to,b,s)?-1:undefined
  for(const kind of [p.kind,p.extra]){
    if(!kind||!reach(p,kind,to,b,s))continue
    if(kind!=='cannon'||!b[to]||!s.flags.includes('blast'))return -1
    const d=Math.sign(to-p.at)*(row(to)===row(p.at)?1:9)
    for(let n=p.at+d;n!==to;n+=d)if(b[n]){
      if(b[n]!.kind!=='general')return n
      break
    }
  }
}
export function checked(pieces:Piece[],side:Side,rules:Setup){
  const b=boardOf(pieces), king=pieces.find(p=>p.side===side&&p.kind==='general')
  return !king||pieces.some(p=>p.side!==side&&path(p,king.at,b,rules)!==undefined)
}
function key(g:Variant){
  const pieces=g.pieces.map(p=>[p.at,p.side,p.kind,p.extra,p.covered,p.frozen,p.muted].join(':')).sort()
  return JSON.stringify([g.turn,pieces,g.stats])
}
export function begin(input:Setup,fen?:string):Variant{
  const rules=validateSetup(input)
  if(fen!==undefined&&rules.veil!=='none')throw Error('揭棋使用完整开局，不能载入明棋局面')
  const base=fen===undefined?start():special(rules)?parseFen(fen):fromFen(fen)
  const stats=():Stats=>({merges:0,score:0,used:[]})
  const g:Variant={...base,rules,stats:{red:stats(),black:stats()},quiet:0,keys:[],pool:[]}
  for(const side of ['red','black'] as const){
    const own=g.pieces.filter(p=>p.side===side)
    if(!own.some(p=>p.kind==='general'))throw Error('需要红帅与黑将')
    if(rules.goal==='three'&&own.length<4)throw Error('先吃三子需要双方各有三枚以上非将帅棋子')
    for(const p of own){
      const n=side==='red'?89-p.at:p.at
      if(p.kind==='general'&&!rules.flags.includes('general')&&![3,4,5,12,13,14,21,22,23].includes(n))throw Error('将帅出宫需要启用相应规则')
      if(p.kind==='advisor'&&!rules.flags.includes('advisor')&&![3,5,13,21,23].includes(n))throw Error('士仕离宫需要启用相应规则')
      if(p.kind==='elephant'&&!rules.flags.includes('elephant')&&![2,6,18,22,26,38,42].includes(n))throw Error('象相越界需要启用相应规则')
      if(p.kind==='pawn'&&!rules.flags.includes('pawn')&&row(n)<5&&(row(n)<3||n%9%2!==0||own.some(q=>q.kind==='pawn'&&q!==p&&q.at%9===p.at%9&&row(side==='red'?89-q.at:q.at)<5)))throw Error('此兵位需要自由兵卒')
    }
  }
  for(const pair of rules.pairs){
    const a=g.pieces.find(p=>p.at===pair.from),b=g.pieces.find(p=>p.at===pair.to)
    const pieces=a&&b&&join(g,a,b,true)
    if(!a||!pieces)throw Error('阵前合成无效，落点须为参与合成的非炮棋子')
    g.pieces=pieces;g.stats[a.side].merges++
  }
  if(rules.veil!=='none'){
    g.pool=opening().filter(p=>p.kind!=='general')
    g.pieces=g.pieces.map((p):Piece=>p.kind==='general'?p:{id:100+p.at,side:p.side,at:p.at,kind:'pawn',name:'暗',covered:true})
  }
  if(checked(g.pieces,opposite(g.turn),rules))throw Error('将帅不能照面，非行棋方不能正被将军')
  g.checked=checked(g.pieces,g.turn,rules)
  if(g.end||!actions(g).next().value)throw Error('初始局面没有可用行动')
  return g
}

// 一步只允许一个操作。借马本手落下即结束；定身、禁吃各占一手，按目标方的行动扣次数。
export function previewAction(g:Variant,a:Play){
  if(a.op!=='open')return transition(g,a)
}
function transition(g:Variant,a:Play,pick?:number){
  if(g.end||!a||!isPosition(a.from)||!isPosition(a.to))return
  const {op,from,to}=a, side=g.turn, enemy=opposite(side)
  const board=boardOf(g.pieces),p=board[from],target=board[to]
  if(!p)return
  const rules=g.rules
  let pool=g.pool,pieces:Piece[],note:string,score=0,captured=false,draw:number|undefined
  const stats={...g.stats[side]}
  if(op==='borrow'||op==='freeze'||op==='mute'){
    if(!rules.flags.includes(op)||stats.used.includes(op))return
    stats.used=[...stats.used,op]
  }
  if(op==='open'){
    if(from!==to||!p.covered||rules.veil==='none'||rules.veil==='camp'&&p.side!==side||g.checked)return
    // 不存暗子映射。沙盘自行抽取，与正式棋局互不影响。纯揭棋不能随机翻出自送将。
    const rest=g.pieces.filter(x=>x!==p)
    const candidates=pool.filter(x=>rules.veil==='camp'?x.side===side:
      x.side===side||!checked([...rest,{...x,at:to}],side,rules))
    const chosen=a.draw!==undefined?candidates.find(x=>x.id===a.draw):candidates[Math.floor((pick??0)*candidates.length)]
    if(!chosen)return
    draw=chosen.id
    pool=pool.filter(x=>x!==chosen)
    pieces=[...rest,{...chosen,at:to}]
    note='揭出'+labels[chosen.side]+chosen.name
  }else if(op==='freeze'||op==='mute'){
    if(from!==to||p.side!==enemy||p.covered||p.kind==='general'||p.muted||p.frozen)return
    pieces=g.pieces.map(x=>x===p?{...p,[op==='freeze'?'frozen':'muted']:3}:x)
    note=names[op]+' · '+p.name
  }else{
    if(p.side!==side||p.covered||p.frozen)return
    if(op==='merge'){
      const joined=target&&join(g,p,target,false)
      if(!joined)return
      pieces=joined; stats.merges++;note='合成'+joined.at(-1)!.name
    }else if(op==='walk'||op==='borrow'){
      if(target&&(target.side===side||target.kind==='general'||target.covered))return
      if(op==='borrow'&&(p.kind==='general'||p.kind==='horse'||p.extra==='horse'||p.muted))return
      const screen=path(p,to,board,rules,op==='borrow')
      if(screen===undefined)return
      pieces=g.pieces.filter(x=>x!==target&&x.at!==screen).map(x=>x===p?{...p,at:to}:x)
      captured=!!target
      score=Number(captured)+Number(screen>=0&&board[screen]?.side===enemy&&!board[screen]?.covered)
      note=(op==='borrow'?'借马 · ':'')+p.name+' '+from+' → '+to+(target?' 吃'+target.name:'')+(screen>=0?' · 连吃炮座':'')
    }else return
  }
  // 解除限制后也不能送将。受限子合成会绕过倒计时，因此两种限制都禁止参与合成。
  pieces=pieces.map(x=>x.side===side&&(x.frozen||x.muted)?
    {...x,frozen:x.frozen&&x.frozen>1?x.frozen-1:undefined,muted:x.muted&&x.muted>1?x.muted-1:undefined}:x)
  if(checked(pieces,side,rules))return
  stats.score+=score
  const check=checked(pieces,enemy,rules)
  return {pieces,turn:enemy,rules,pool,stats:{...g.stats,[side]:stats},note:labels[side]+note,
    action:{op,from,to,draw},last:{from,to},checked:check,keys:g.keys,quiet:captured?0:g.quiet+1} as Variant
}

export function* actions(g:Variant,only?:Op,at?:number):Generator<Play>{
  if(g.end)return
  for(const p of g.pieces){
    if(at!==undefined&&at!==p.at)continue
    const from=p.at
    if(p.covered){
      const a:Play={op:'open',from,to:from}
      if((!only||only==='open')&&transition(g,a))yield a
    }else if(p.side!==g.turn){
      for(const op of ['freeze','mute'] as const){
        const a={op,from,to:from}
        if((!only||only===op)&&transition(g,a))yield a
      }
    }else {
      for(const op of ['walk','borrow','merge'] as const){
        if(only&&op!==only||op==='borrow'&&!g.rules.flags.includes('borrow')||
          op==='merge'&&!g.rules.flags.some(k=>k in combos))continue
        for(let to=0;to<90;to++){
          const a={from,to,op}
          if(transition(g,a))yield a
        }
      }
    }
  }
}
// 外部请求不允许指定揭子结果；只在回放已记录事件时使用 draw。
export function advance(g:Variant,a:Play,replay=false):Variant|undefined{
  if(!a)return
  if(!special(g.rules)){
    if(a.op!=='walk')return
    const normal=move(g,a.from,a.to)
    return normal&&{...normal,action:a,rules:g.rules,pool:[],stats:g.stats,keys:[],quiet:normal.trail?.length??0}
  }
  if(!replay&&a.draw!==undefined||replay&&a.op==='open'&&a.draw===undefined)return
  const n=transition(g,a,Math.random())
  if(!n)return
  const goal=g.rules.goal
  if(goal!=='normal'&&n.stats[g.turn].score>=(goal==='three'?3:1)){
    n.end='goal';n.winner=g.turn
  }else if(actions(n).next().done){
    n.end=n.checked?'checkmate':'stalemate';n.winner=g.turn
  }else if(n.quiet>=drawLimit)n.end='no-capture'
  else if(n.quiet){
    n.keys=[...g.keys,key(g)]
    const current=key(n)
    if(n.keys.filter(k=>k===current).length>=2)n.end='repetition'
  }else n.keys=[]
  return n
}
export function variantReplay(s:Setup,fen:string|undefined,list:Play[]){
  const history=[begin(s,fen)]
  for(const a of list){
    const next=advance(history.at(-1)!,a,true)
    if(!next)throw Error('记录中有非法操作')
    history.push(next)
  }
  return history
}
export function plays(history:Game[]){
  return history.slice(1).map(g=>(g as Variant).action!)
}

// 使用变体的普通吃法检查当前的威胁。未发动的技能和未翻开的身份不参与推测。
// 假想吃子和回吃都经过相同的将帅安全及限制检查，防止把被定身的棋子当作保护。
function exposed(g:Variant,p:Piece,light:boolean){
  if(p.covered||p.kind==='general')return false
  const turn=opposite(p.side)
  const enemy={...g,turn}
  for(const attacker of g.pieces){
    if(attacker.side!==turn||attacker.covered)continue
    const hit=transition(enemy,{op:'walk',from:attacker.at,to:p.at})
    if(!hit)continue
    const rank=(q:Piece)=>q.extra||q.kind==='rook'?3:q.kind==='horse'||q.kind==='cannon'?2:1
    if(light&&(rank(p)===3||rank(attacker)<rank(p)))return true
    if(!hit.pieces.some(q=>q.side===p.side&&transition(hit,{op:'walk',from:q.at,to:p.at})))return true
  }
  return false
}
export function variantLights(g:Variant,mine:Side){
  const lights=new Map<number,'danger'|'opportunity'>()
  if(g.end)return lights
  const board=boardOf(g.pieces)
  const king=g.pieces.find(p=>p.kind==='general'&&p.side===g.turn)!
  for(const p of g.pieces){
    if(g.checked&&(p.at!==g.last?.to||p.side===g.turn||path(p,king.at,board,g.rules)===undefined))continue
    if(exposed(g,p,true))lights.set(p.at,p.side===mine?'danger':'opportunity')
  }
  return lights
}
export function variantHints(g:Variant,op:Op,from:number){
  const map=new Map<number,'safe'|'risky'>()
  for(const a of actions(g,op,from)){
    const n=previewAction(g,a)
    if(!n)continue
    const goal=g.rules.goal
    const won=goal!=='normal'&&n.stats[g.turn].score>=(goal==='three'?3:1)
    const target=n.pieces.find(p=>p.at===a.to)!
    map.set(a.to,!won&&exposed(n,target,false)?'risky':'safe')
  }
  return map
}
