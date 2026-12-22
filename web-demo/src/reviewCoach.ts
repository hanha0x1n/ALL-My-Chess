// 普通复盘的五档评语。只用已验证的局面、真实引擎主变化和本局战术。
// 模拟从走前开始，第一步是实战或推荐，后续不会写回棋谱。
import {legalMoves,move,type Game,type Piece} from './game.ts'
import type {Step} from './rules/movement.ts'
import {notation} from './notation.ts'
import {analyse,words} from './tactics.ts'
import {categories,type Dimension} from './reviewRadar.ts'
import {assess,type Analysis} from './review.ts'

export type Grade='差'|'劣'|'中'|'优'|'AI'
export type Variation={title:string;boards:Game[];names:string[]}
export type Lesson={tags:Dimension[];grade:Grade;reason:string;lines:Variation[];loss?:number}
const values={rook:9,horse:4,cannon:4,advisor:2,elephant:2,pawn:1,general:0}
const value=(p?:Piece)=>p?values[p.kind]:0
const name=(p:Piece)=>({rook:'車',horse:'马',cannon:'炮',pawn:p.name,advisor:p.name,elephant:p.name,general:p.name})[p.kind]
const victim=(a:Game,b:Game)=>a.pieces.find(p=>p.id===b.capturedId)
const material=(g:Game,side:Game['turn'])=>g.pieces.reduce((n,p)=>n+value(p)*(p.side===side?1:-1),0)
export const good=(g:Grade)=>g==='AI'||g==='优'
export const poor=(g:Grade)=>g==='差'||g==='劣'

// 碰到长将禁着、终局或不完整主变化就在上一手停止。
export function variation(g:Game,title:string,steps:Step[]):Variation{
  const boards=[g],names:string[]=[]
  for(const s of steps){
    const next=move(g,s.from,s.to)
    if(!next)break
    boards.push(next)
    names.push(notation(g,s))
    g=next
  }
  return {title,boards,names}
}

// 假设对方接受弃子。仅当确实能吃、没有等价交换，并且皮卡鱼认可实战时追加搜索。
export function acceptance(before:Game,actual:Game,a:Analysis,b:Analysis){
  const s=actual.last!
  const placed=actual.pieces.find(p=>p.at===s.to)
  if(actual.end||value(placed)<4||value(victim(before,actual))>=value(placed)||
    a.best?.from!==s.from||a.best.to!==s.to||b.kind==='missing'||b.red*(before.turn==='red'?1:-1)<0)return
  const take=legalMoves(actual).filter(t=>t.to===s.to).sort((x,y)=>
    value(actual.pieces.find(p=>p.at===x.from))-value(actual.pieces.find(p=>p.at===y.from)))[0]
  if(!take)return
  const branch=move(actual,take.from,take.to)
  if(branch&&!branch.end)return branch
}

export function lesson(frames:Game[],i:number,a?:Analysis,b?:Analysis,branch?:{pos:Game;score:Analysis},previous?:Analysis):Lesson|undefined{
  const before=frames[i-1],actual=frames[i],s=actual?.last
  if(!before||!actual||!s||!a||!b)return
  const result=assess(before.turn,s,a,b)
  if(!result)return
  const {loss}=result
  const same=a.best?.from===s.from&&a.best.to===s.to
  const played=variation(before,'实战后续',[s,...b.pv??[]])
  const lines=[played]
  const best=!same&&a.pv?variation(before,'推荐走法',a.pv):undefined
  if(best?.names.length)lines.push(best)
  const side=before.turn,sign=side==='red'?1:-1
  const feedback=analyse(before,actual,i,frames[i-2])
  const tactic=feedback.hits.find(k=>['pinRook','pinHorse','pinCannon','fork','skewer','reveal','trap'].includes(k))
  const tags=categories(i,played,best,a,b,!!tactic||feedback.mates.length>0)
  const report=(grade:Grade,reason:string):Lesson=>({grade,reason,lines,loss,tags})
  const caught=victim(before,actual)
  const placed=actual.pieces.find(p=>p.at===s.to)!
  const reply=played.names[1]
  const tip=best?.names[0]?'可改走'+best.names[0]+'。':''
  const end=played.boards.at(-1)!
  const opening=i<=12
  if(actual.winner===side){
    const finish=feedback.mates[0]
    return report(same?'AI':'优',actual.end==='checkmate'?
      '漂亮！'+(finish?'用'+words[finish]+'收官，':'这一步将军，')+'对方已无合法应手。':
      actual.end==='stalemate'?'好棋！封住所有出路，困毙对方。':'好棋！本手按棋规获胜。')
  }
  if(branch&&same&&branch.pos.last){
    const alt=variation(before,'若对方吃子',[s,branch.pos.last,...branch.score.pv??[]])
    const last=alt.boards.at(-1)!
    const wins=last.winner===side&&last.end==='checkmate'
    const attack=branch.score.red*sign
    const gain=material(last,side)-material(before,side)
    if(alt.names.length>=3&&(wins||(!last.end&&((branch.score.kind==='mate'&&attack>0)||
       (branch.score.kind==='cp'&&attack>=180&&gain>=3))))){
      lines.unshift(alt)
      const effect=wins?(alt.names.length===3?'直接绝杀':'，沿这条变化可将死对方'):
        branch.score.kind==='mate'?'，皮卡鱼算出了杀棋':'，这条变化能反得子力优势'
      return report('AI','妙手！看似弃'+name(placed)+'，若对方走'+alt.names[1]+'吃下，接着'+alt.names[2]+effect+'。')
    }
  }
  if(result.missed){
    if(best?.names.length)lines.reverse()
    return report('差','错过杀机。'+tip+(best?.boards.at(-1)?.end==='checkmate'?'按推荐变化可以将死。':'皮卡鱼在走前算出了杀棋。'))
  }
  if(result.exposed)return report('差','这一步给了对方杀机。'+(reply?'对方可走'+reply+'发起攻势。':'')+tip)
  if(actual.end&&!actual.winner){
    if(a.kind==='cp'&&a.red*sign>=180&&!same)return report('劣','优势局面走成和棋，失去了继续争胜的机会。'+tip)
    return report(a.red*sign< -180?'优':'中',a.red*sign< -180?'守得漂亮！在不利局面下争到了和棋。':'本手达成和棋。')
  }
  // 只描述模拟线中确实发生的吃子，先核对整段交换，不能把对等交换说成白送。
  const delta=material(end,side)-material(before,side)
  const captures=played.boards.slice(1).map((g,j)=>victim(played.boards[j]!,g))
  const lost=captures.findIndex(p=>p?.side===side&&value(p)>=4)
  // 主变化可能恰好截在吃子处。末子能被马上换回时，不断言交换结论。
  const lastTake=end.last&&captures.at(-1)&&legalMoves(end).some(t=>t.to===end.last!.to)
  const costly=lost>0&&delta<=-3&&!lastTake
  const back=frames[i-2]?.last
  const tempo=opening&&!caught&&!before.checked&&!actual.checked&&back?.to===s.from&&back.from===s.to
  const quietOpening=opening&&!costly&&!tempo
  const bad=quietOpening?150:80
  if(!same&&loss!==undefined&&loss>=bad){
    const grade=loss>=(quietOpening?300:200)?'差':'劣'
    const pressure=played.boards.findIndex((p,n)=>n>=4&&n%2===0&&p.checked)
    const follow=pressure>0?'，后续还有'+played.names[pressure-1]+'将军。':'，局面估值下降 '+loss+' 分。'
    const why=costly?'实战后再走 '+lost+' 手，对方可用'+played.names[lost]+'吃掉我方'+name(captures[lost]!)+'，这段交换亏子。':
      tempo?'刚走出的'+name(placed)+'又退回原位，开局慢了一拍。':
      reply?'对方可走'+reply+(played.boards[2]?.checked?'抢先将军':captures[1]?'吃掉我方'+name(captures[1]!):'')+follow:
      '这一步让局面估值下降 '+loss+' 分。'
    return report(grade,why+tip)
  }
  const mate=b.kind==='mate'&&b.red*sign>0
  const won=captures.find(p=>p&&p.side!==side&&value(p)>=4)
  const gain=won&&delta>=3&&!lastTake&&captures.indexOf(won)<=4
  const solid=(loss??0)<=45&&!costly&&!(b.kind==='mate'&&b.red*sign<0)
  const critical=mate||tactic||gain||(before.checked&&same&&legalMoves(before).length>1&&
    (b.kind==='cp'&&b.red*sign>=0)&&!!caught)
  if(solid&&critical){
    const praise=mate?'杀招精准！'+(end.end==='checkmate'?'沿模拟变化可以将死对方。':'皮卡鱼已算出后续杀棋。'):
      tactic?'好棋！这手形成'+words[tactic]+'，'+(gain?'模拟中还能赢得子力。':'给对方出了难题。'):
      gain?'算得准！在这条变化中吃到对方'+name(won)+'，交换后赚了子力。':
      '应将漂亮！吃掉对方'+name(caught!)+'，同时化解将军。'
    return report(same?'AI':'优',praise)
  }
  if(b.kind==='mate'&&b.red*sign<0)return report('中','走前已经面临杀棋，这手仍未脱险。')
  // 对手刚刚失误，抓住机会走出首选也值得回看。用双方同一视角比较这三帧。
  if(same&&previous?.kind==='cp'&&a.kind==='cp'&&b.kind==='cp'&&before.last&&
     (a.red-previous.red)*sign>=200&&(b.red-previous.red)*sign>=160&&
     (previous.best?.from!==before.last.from||previous.best.to!==before.last.to)){
    return report('AI','机会抓得准！对方上一步露出破绽，这手'+notation(before,s)+
      (caught?'吃下对方'+name(caught)+'，':'，')+'把局势往有利的方向推进了。')
  }
  if(opening)return report('中','开局有多种可行走法。'+(same?'这手也是皮卡鱼的首选。':'这手可以保留。'))
  if(same&&solid&&before.checked&&!costly&&legalMoves(before).length>1){
    return report('AI','应对准确！在多种应将走法中，找到了皮卡鱼的首选。')
  }
  return report('中',same?'与皮卡鱼首选一致。':'还有其他可行走法。'+tip)
}
