// 创造模式的几何走法与攻击线。试走、将军、亮灯和复活选点共用同一张棋盘。
import {reaches} from './rules/movement.ts'
import {opening,type Piece,type PieceKind,type Side,type LoanKind} from './pieces.ts'
import type {Setup,Variant} from './variant.ts'
import {isPosition} from './coordinates.ts'

export const combos={rh:'車马',rc:'車炮',hc:'马炮',aa:'双士',ae:'士象',ha:'士马',ce:'象炮'} as const
const letters={rook:'r',horse:'h',cannon:'c',advisor:'a',elephant:'e',general:'k',pawn:'p'}
export const inHomeHalf=(p:Piece)=>p.side==='red'?p.at>=45:p.at<45
export function combination(a:Piece,b:Piece){
  if(!inHomeHalf(a)||!inHomeHalf(b))return
  if(a.bond===b.id||b.bond===a.id||a.id===b.id||a.side!==b.side||[a,b].some(p=>p.covered||p.extra||p.frozen||p.muted))return
  const key=letters[a.kind]+letters[b.kind],other=letters[b.kind]+letters[a.kind]
  return (Object.keys(combos) as (keyof typeof combos)[]).find(k=>k===key||k===other)
}
export function hasKind(p:Piece,k:PieceKind){return p.kind===k||p.extra===k}
export const boardOf=(pieces:Piece[])=>{
  const board=Array<Piece|undefined>(90)
  for(const p of pieces)board[p.at]=p
  return board
}
export const row=(n:number)=>Math.floor(n/9)
const palace=(n:number)=>n%9>=3&&n%9<=5&&n<27
const guards=[3,5,13,21,23],bishops=[2,6,18,22,26,38,42]
const doubleAdvisor=(p:Piece)=>p.kind==='advisor'&&p.extra==='advisor'

// 编辑和复活都按本方视角核对士象能到达的点。复活时不考虑沿途的临时堵子。
export function homeAllowed(p:Piece,at:number,s:Setup){
  const n=p.side==='red'?89-at:at, flags=s.flags
  if(p.kind==='general')return flags.includes('general')||palace(n)
  // 双士仍按士的活动范围选复活点。其它成品还可以靠另一种走法到达。
  if(p.extra&&!doubleAdvisor(p))return true
  if(p.kind==='advisor')return s.veil!=='none'||flags.includes('advisor')||
    (flags.includes('eight')?palace(n):guards.includes(n))
  if(p.kind==='elephant'){
    if(s.veil!=='none'||flags.includes('diagonal')||flags.includes('elephant'))return true
    return flags.includes('step')?row(n)<=4:bishops.includes(n)
  }
  return true
}

type Board=ReturnType<typeof boardOf>
function reach(p:Piece,k:PieceKind,to:number,b:Board,rules:Setup){
  const x=to%9-p.at%9,y=row(to)-row(p.at),dx=Math.abs(x),dy=Math.abs(y)
  const flags=rules.flags,n=p.side==='red'?89-to:to
  if(k==='pawn'&&flags.includes('pawn'))return dx+dy===1
  if(k==='general'&&flags.includes('general')&&dx+dy===1)return true
  if(k==='horse'&&flags.includes('freeHorse'))return dx*dy===2
  if(k==='advisor'){
    // 跳转只是双士的额外走法，起终点都必须是己方五个士位。普通士步仍受独立开关控制。
    if(doubleAdvisor(p)&&guards.includes(n)&&guards.includes(p.side==='red'?89-p.at:p.at))return true
    const free=rules.veil!=='none'||flags.includes('advisor')||hasKind(p,'elephant')
    return (free||palace(n))&&(flags.includes('eight')?Math.max(dx,dy)===1:dx===1&&dy===1)
  }
  if(k==='elephant'){
    const diagonal=flags.includes('diagonal')
    if(!diagonal&&rules.veil==='none'&&!flags.includes('elephant')&&!hasKind(p,'advisor')&&row(n)>4)return false
    if(dx+dy===1&&flags.includes('step'))return true
    if(dx!==dy)return false
    if(dx===2&&flags.includes('freeEye'))return true
    if(!diagonal)return dx===2&&!b[(p.at+to)/2]
    const delta=Math.sign(x)+9*Math.sign(y)
    for(let i=1;i<dx;i++)if(b[p.at+delta*i])return false
    return true
  }
  return reaches(b,p.kind===k?p:{...p,kind:k},to)
}

function loanReaches(p:Piece,kind:LoanKind,to:number,b:Board,s:Setup){
  if(kind==='both')return reach(p,'horse',to,b,s)||reach(p,'rook',to,b,s)
  return reach(p,kind,to,b,s)
}

// 普通着法返回 -1，炮击返回炮座位置。合成子只有真正隔子吃时才触发炮的效果。
function route(p:Piece,to:number,b:Board,s:Setup){
  if(!isPosition(to)||p.at===to||p.frozen||(p.muted||p.lives)&&b[to])return
  // 暗炮仍须找出实际炮座，供迫击炮、炮吃炮座和护盾结算。只用原位棋种，不读取底牌。
  if(p.covered&&p.kind!=='cannon')return reaches(b,p,to)?-1:undefined
  // 挂着借步的棋子只能走空点，包括原本能吃的点。授予时不凭空产生借步将军。
  if(p.loan){
    if(b[to]&&b[to]?.kind!=='general')return
    if(!b[to]&&loanReaches(p,p.loan.kind,to,b,s))return -1
  }
  if(p.checkAs&&b[to]?.kind==='general'&&loanReaches(p,p.checkAs,to,b,s))return -1
  for(const kind of [p.kind,p.extra]){
    if(!kind||!reach(p,kind,to,b,s))continue
    if(kind!=='cannon'||!b[to])return -1
    const d=Math.sign(to-p.at)*(row(to)===row(p.at)?1:9)
    for(let n=p.at+d;n!==to;n+=d)if(b[n]){
      if(!s.flags.includes('blast')||b[n]!.kind!=='general')return n
      break
    }
  }
}
// 仅限制有炮座的直接吃马。暗子看原位，合成子看两种身份，車炮的直吃不受限。
// 双方各走一次为一回合。旧记录按原来五手的限制重演。
export const horseBanPlies=(s:Setup)=>s.legacyTiming?5:5*2
function protectedHorse(target:Piece|undefined,s:Setup,ply:number){
  return ply<horseBanPlies(s)&&target&&hasKind(target,'horse')&&s.flags.includes('openingHorse')
}
export function path(p:Piece,to:number,b:Board,s:Setup,ply=0){
  const screen=route(p,to,b,s)
  if(screen!==undefined&&screen>=0&&protectedHorse(b[to],s,ply))return
  return screen
}
export function blockedCannonShot(g:Variant,from:number,to:number){
  if(g.ply>=horseBanPlies(g.rules)||!g.rules.flags.includes('openingHorse'))return false
  const b=boardOf(g.pieces),p=b[from]
  return !!p&&!!protectedHorse(b[to],g.rules,g.ply)&&(route(p,to,b,g.rules)??-1)>=0
}
export function checked(pieces:Piece[],side:Side,rules:Setup){
  const b=boardOf(pieces), king=pieces.find(p=>p.side===side&&p.kind==='general')
  return !king||pieces.some(p=>p.side!==side&&path(p,king.at,b,rules)!==undefined)
}
const standard=opening()
export function revived(p:Piece,at:number):Piece{
  const frozen=hasKind(p,'rook')?5:hasKind(p,'horse')?3:hasKind(p,'cannon')?2:undefined
  return {id:p.id,kind:p.kind,side:p.side,at,name:p.name,extra:p.extra,sources:p.sources,frozen}
}
// 全部候选中优先安全点，再按原位、底线、第二线、第三线排序。绝不将死子复活到挡不住将军的位置。
export function revivalPoint(g:Variant,p:Piece){
  const side=p.side
  const order=new Set(standard.filter(q=>q.side===side&&hasKind(p,q.kind)).map(q=>q.at))
  for(let i=0;i<27;i++)order.add(side==='black'?i:89-i)
  const board=boardOf(g.pieces)
  let fallback:number|undefined
  for(const at of order){
    if(board[at]||!homeAllowed(p,at,g.rules))continue
    // 出宫、过河只放宽边界，斜走仍受格色限制。能直走时才能变换格色。
    if((!p.extra||doubleAdvisor(p))&&g.rules.veil==='none'){
      const n=side==='red'?89-at:at,flags=g.rules.flags
      if(p.kind==='advisor'&&!flags.includes('eight')&&n%2===0)continue
      if(p.kind==='elephant'&&!flags.includes('step')&&
        (flags.includes('diagonal')?n%2!==0:row(n)%2!==0||n%9%2!==0))continue
    }
    const piece=revived(p,at),pieces=[...g.pieces,piece]
    if(checked(pieces,side,g.rules))continue
    fallback??=at
    const b=boardOf(pieces)
    const attacked=pieces.some(q=>{
      if(q.side===side)return false
      const screen=path(q,at,b,g.rules,g.ply)
      if(screen===undefined)return false
      const mortar=screen>=0&&g.rules.flags.includes('mortar')
      const after=pieces.filter(x=>x!==piece&&!(x.at===screen&&g.rules.flags.includes('blast')))
        .map(x=>x===q&&!mortar?{...x,at}:x)
      return !checked(after,q.side,g.rules)
    })
    if(!attacked)return at
  }
  return fallback
}
