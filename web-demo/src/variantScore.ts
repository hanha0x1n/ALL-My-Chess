// 变体人机的估值只依赖可见局面。搜索和技能比较都用同一套分值，绝不取实战底牌。
import type {Piece,Side} from './pieces.ts'
import {boardOf,checked,path,previewAction,type Variant} from './variant.ts'
import {goalOutcome,progress} from './variantGoals.ts'
import {opposite} from './rules/movement.ts'

export const win=100000
const values={general:0,rook:100,horse:48,cannon:50,elephant:22,advisor:21,pawn:13}
export const worth=(p:Piece)=>values[p.kind]+(p.extra?values[p.extra]:0)
export const near=(a:Piece,b:Piece)=>Math.max(Math.abs(a.at%9-b.at%9),Math.abs(Math.floor(a.at/9)-Math.floor(b.at/9)))<=1
const weights={normal:0,twelve:18,army:36,checks:6}

export function outcome(g:Variant,side:Side){
  const result=g.end?g:goalOutcome(g)
  if(result)return result.winner?(result.winner===side?win:-win):0
}

// 开局鼓励出动、过河和控制中路。合成损失一枚独立行动的棋子，按新增走法补偿。
function active(p:Piece,g:Variant){
  const center=4-Math.abs(p.at%9-4)
  const rank=p.side==='red'?9-Math.floor(p.at/9):Math.floor(p.at/9)
  let value=worth(p)
  if(p.kind==='general')value-=rank*3+(4-center)*1.5
  if(p.kind==='pawn')value+=rank>=5?(rank===9?6:13)+center:rank===4?2:0
  if(p.kind==='horse')value+=1.6*center+Math.min(4,rank)+(g.rules.flags.includes('freeHorse')?6:0)
  if(p.kind==='rook')value+=.65*center+Math.min(4,rank)*.9
  if(p.kind==='cannon')value+=center*.8
  if(p.kind==='elephant'&&g.rules.flags.includes('diagonal'))value+=37
  if(p.kind==='advisor'&&g.rules.flags.includes('advisor'))value+=4
  if(p.extra)value+=p.extra===p.kind?-9:4
  if(p.frozen)value*=1-.1*Math.min(4,p.frozen)
  if(p.muted)value*=1-.07*Math.min(4,p.muted)
  if(p.lives)value*=.52
  if(p.shield)value+=3+.08*value
  if(p.loan)value+=2
  return value
}
export function evaluate(g:Variant,side:Side){
  const result=outcome(g,side)
  if(result!==undefined)return result
  const goal=g.rules.goal,other=opposite(side)
  const a=progress(g,side),b=progress(g,other)
  let score=(a-b)*weights[goal]
  if(goal==='checks')score+=(a*a-b*b)*.6
  if(g.checked)score+=g.turn===side?-6:6
  // 阵营揭棋各算各的剩余子力。纯揭棋按混合池计算，不能把暗車当作已知的大子。
  const mixed=g.rules.veil==='mixed'
  let mine=0,theirs=0,myCount=0
  for(const face of g.pool){
    if(face.side===side){mine+=worth(face);myCount++}else theirs+=worth(face)
  }
  for(const p of g.pieces){
    const sign=p.side===side?1:-1
    if(p.covered){
      const expected=mixed?(mine-theirs)/Math.max(1,g.pool.length):
        sign>0?mine/Math.max(1,myCount):-theirs/Math.max(1,g.pool.length-myCount)
      score+=expected+sign*(1+worth(p)*.055)
    }else score+=sign*active(p,g)
    if(p.bomb){
      const imminent=p.bomb===1&&(g.rules.legacyTiming?p.side===g.turn:p.side!==g.turn)
      for(const q of g.pieces)if(near(p,q))
        score-=(q.side===side?1:-1)*(q.kind==='general'?650:worth(q))*(imminent?.94:.68)/p.bomb
    }
  }
  return score
}

// 只对真正能吃到的目标计算交换。处理回吃、定身、护盾、迫击炮原地留子和自爆。
export function loss(g:Variant,p:Piece){
  if(p.kind==='general'||p.shield||(p.lives??0)>1)return 0
  const b=boardOf(g.pieces),side=opposite(p.side)
  let worst=0
  for(const q of g.pieces){
    if(q.side!==side||path(q,p.at,b,g.rules,g.ply)===undefined)continue
    const n=previewAction(g.turn===side?g:{...g,turn:side},{op:'walk',from:q.at,to:p.at})
    if(!n||n.pieces.some(x=>x.id===p.id)||outcome(n,side)===-win)continue
    const attacker=n.pieces.find(x=>x.id===q.id)
    const board=boardOf(n.pieces)
    const recapture=!attacker||n.pieces.some(x=>x.side===p.side&&path(x,attacker.at,board,n.rules,n.ply)!==undefined&&
      !!previewAction(n,{op:'walk',from:x.at,to:attacker.at})?.pieces.every(t=>t.id!==q.id))
    const cost=(p.covered?32:worth(p))-(recapture?(q.covered?32:worth(q)):0)
    worst=Math.max(worst,cost)
  }
  return worst
}

// 按剩余身份的实际张数加权。揭开后的可行局面取加权中位样本继续搜索，
// 其余身份参与风险估计。试走用的暗面原位字不能冒充已揭开的車或炮将死对方。
export function reveal(g:Variant,n:Variant,slot:Piece){
  const moved=n.pieces.find(p=>p.id===slot.id)
  if(!moved)return {next:n,bias:0}
  const mixed=g.rules.veil==='mixed'
  const faces=new Map<string,{face:Piece;count:number}>()
  for(const face of g.pool){
    if(!mixed&&face.side!==slot.side)continue
    const key=face.side+face.kind
    const entry=faces.get(key)
    if(entry)entry.count++
    else faces.set(key,{face,count:1})
  }
  let total=0,legal=0,sum=0
  const samples:{next:Variant;value:number;count:number}[]=[]
  for(const {face,count} of faces.values()){
    total+=count
    const own=face.side===slot.side
    const piece={...face,at:moved.at,muted:moved.muted,veilId:slot.id}
    const pieces=n.pieces.map(p=>p===moved?piece:p)
    if(!own&&checked(pieces,slot.side,g.rules))continue
    const next={...n,pieces,checked:checked(pieces,n.turn,n.rules),pool:g.pool.filter(p=>p!==face)}
    const danger=own?loss(next,piece):0
    // 纯揭棋尤其要防止在己方将帅身旁翻出对方的进攻子。
    const king=pieces.find(p=>p.side===slot.side&&p.kind==='general')
    const close=!own&&king&&near(king,piece)?10:0
    const value=(own?1:-1)*worth(face)*.12+(next.checked?7:0)-danger*.55-close
    legal+=count
    sum+=count*value
    samples.push({next,value,count})
  }
  let middle=0
  const median=samples.sort((a,b)=>a.value-b.value).find(s=>(middle+=s.count)*2>=legal)
  return {next:median?.next??n,bias:legal?sum/legal-34*(total-legal)/total:-win}
}
