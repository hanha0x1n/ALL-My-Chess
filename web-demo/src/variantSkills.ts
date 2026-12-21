// 每次行动只结算一次状态。状态随棋子编号移动；效果、阵亡表和棋谱都属于局面快照。
import type {Piece,Side} from './pieces.ts'
import type {Cast,Variant} from './variant.ts'
import {revivalPoint,revived,row} from './variantMoves.ts'

export type Effect={kind:'block'|'mortar'|'burst'|'revive'|'shield'|'heart'|'fuse'|'clean'|'loss';at:number;from?:number;firstLoss?:number}
export const guarded=(p:Piece)=>!!p.shield||(p.lives??0)>1
export function hit(p:Piece):Piece{
  return p.shield?{...p,shield:undefined}:{...p,lives:p.lives!-1}
}
// 合成占用本方一手，剩一次的借步本手就会到期。余下效果由 resolveEffects 统一扣减。
export function mergedLoan(a:Piece,b:Piece):Piece['loan']{
  const active=(p:Piece)=>p.loan&&p.loan.turns>1?p.loan:undefined
  const left=active(a),right=active(b)
  if(left&&right)return {kind:'both',turns:2}
  return left??right
}
export function cast(g:Variant,a:Cast,fx:Effect[]){
  const {op,from,to}=a,side=g.turn
  const p=g.pieces.find(q=>q.at===from)
  const grave=g.grave
  if(op==='revive'){
    const dead=grave.find(q=>q.id===a.id&&q.side===side)
    if(!dead||dead.kind==='general'||from!==to||revivalPoint(g,dead)!==to)return
    fx.push({kind:'revive',at:to})
    return {pieces:[...g.pieces,revived(dead,to)],grave:grave.filter(q=>q!==dead),name:dead.name}
  }
  if(!p||p.covered||(op!=='cupid'&&from!==to))return
  let next:Piece
  if(op==='freeze'||op==='mute'){
    if(p.side===side||p.kind==='general'||(op==='freeze'?p.frozen:p.muted))return
    next={...p,[op==='freeze'?'frozen':'muted']:3}
  }else{
    if(p.side!==side||p.kind==='general'&&op!=='clean')return
    if(op==='borrow'||op==='borrowRook'){
      const kind=op==='borrow'?'horse':'rook'
      if(p.kind===kind||p.extra===kind||p.loan)return
      next={...p,loan:{kind,turns:2}}
    }else if(op==='shield'){
      next={...p,shield:3};fx.push({kind:'shield',at:from})
    }else if(op==='bomb'){
      next={...p,bomb:5};fx.push({kind:'fuse',at:from})
    }else if(op==='clean'){
      next={...p,frozen:undefined,muted:undefined,bomb:undefined,bond:undefined,lives:undefined,shield:Math.max(p.shield??0,1)}
      fx.push({kind:'clean',at:from})
    }else if(op==='cupid'){
      const b=g.pieces.find(q=>q.at===to)
      if(!b||b===p||b.side!==side||b.covered||b.kind==='general')return
      next={...p,lives:3,bond:b.id}
      fx.push({kind:'heart',at:from},{kind:'heart',at:to})
    }else return
  }
  return {pieces:g.pieces.map(q=>q===p?next:q),grave,name:p.name}
}
const dec=(n:number|undefined)=>n&&n>1?n-1:undefined
export function resolveEffects(input:Piece[],side:Side,dead:Piece[],fx:Effect[],moved?:number,legacy=false){
  const bursts:Piece[]=[]
  const pieces=input.map(p=>{
    // 引信在对手落子后结算，持有者移动炸弹后，对手仍有一次应对机会。
    if(p.bomb&&(legacy?p.side===side:p.side!==side)){
      if(p.bomb===1)bursts.push(p)
      p={...p,bomb:dec(p.bomb)}
    }
    if(p.side!==side)return p.shield?{...p,shield:dec(p.shield)}:p
    if(!p.frozen&&!p.muted&&!p.loan)return p
    const used=p.id===moved&&!!p.loan
    const loan=!used&&p.loan&&p.loan.turns>1?{...p.loan,turns:p.loan.turns-1}:undefined
    return {...p,frozen:dec(p.frozen),muted:dec(p.muted),loan,
      checkAs:used?p.loan?.kind:undefined}
  })
  return detonate(pieces,bursts,dead,fx)
}
// 预警复用爆炸与殉情结算，不提前扣除禁吃、护盾等效果。
export function detonate(input:Piece[],bursts:Piece[],dead:Piece[]=[],fx:Effect[]=[]){
  let pieces=input
  function removeWhen(predicate:(p:Piece)=>boolean){
    pieces=pieces.filter(p=>{
      if(!predicate(p))return true
      dead.push(p)
      return false
    })
  }
  // 殉情跟踪 B 的身份。合成不算死亡，合成子真正阵亡时才触发。
  function hearts(){
    let count
    do{
      count=dead.length
      removeWhen(p=>{
        if(p.bond===undefined||!dead.some(q=>q.id===p.bond||q.sources?.includes(p.bond!)))return false
        fx.push({kind:'loss',at:p.at});return true
      })
    }while(count!==dead.length)
  }
  if(dead.length)hearts()
  for(const bomb of bursts){
    if(!pieces.some(q=>q.id===bomb.id))continue
    fx.push({kind:'burst',at:bomb.at,firstLoss:dead.length})
    removeWhen(p=>Math.abs(row(p.at)-row(bomb.at))<=1&&Math.abs(p.at%9-bomb.at%9)<=1)
    hearts()
  }
  return pieces
}
