// 变体人机和支招共享选招。每层复用裁判试走，只比较公开信息；临时技能不写入原局。
import {groups,variantKey,beforeChoices,beforeSkill,boardOf,candidates,actions,legalSuggestion,type Cast,type Play,type Variant} from './variant.ts'
import {hasKind,path} from './variantMoves.ts'
import {evaluate,loss,outcome,reveal,win} from './variantScore.ts'
import {bestSkill} from './variantSkillAI.ts'
export {evaluate} from './variantScore.ts'
export {chooseCast} from './variantSkillAI.ts'

export const budgets=[50,90,180,350,580]
const profiles=[
  {depth:1,width:0,noise:15,safety:.12},
  {depth:1,width:0,noise:5,safety:.85},
  {depth:2,width:12,noise:2,safety:.95},
  {depth:3,width:6,noise:.6,safety:1},
  {depth:5,width:9,noise:0,safety:1}
] as const

type Option={action:Play;next:Variant;before?:Cast;bias:number;value:number;terminal:boolean}
type Limits={ms?:number;cancelled?:()=>boolean;report?:(a:Play)=>void;plan?:boolean;random?:()=>number}
export function analyseVariant(game:Variant,difficulty:number,limits:Limits={}){
  const level=Number.isInteger(difficulty)?Math.max(0,Math.min(4,difficulty)):1
  const profile=profiles[level]!,random=limits.random??Math.random
  const start=performance.now(),end=start+(limits.ms??budgets[level]!)
  // 底牌只保存在宿主的 WeakMap。直接调用、Worker、支招均从公开副本开始。
  const g={...game},options:Option[]=[]
  let examined=0,replies=0,limited=false,depth=0
  const stop=()=>limited||=performance.now()>=end||!!limits.cancelled?.()
  const result=(best?:Option)=>({action:best?.action,before:best?.before,examined,replies,depth,limited,elapsed:performance.now()-start})
  const report=(best:Option)=>{if(!best.before)limits.report?.(best.action)}
  const noise=()=>profile.noise?(random()-.5)*profile.noise:0
  const ordered=(a:Option,b:Option)=>b.value-a.value
  const side=g.turn
  const skills=groups[1].items.some(([k])=>g.rules.flags.includes(k)&&
    (!g.stats.red.used.includes(k)||!g.stats.black.used.includes(k)))
  const after=limits.plan&&skills
  const seen=new Set(g.trail?.map(t=>t.before))
  // 进阶会检查走后全盘最亏的一处，避免只顾刚走的子，放任旁边的車白丢。
  const baseline=new Map<string,boolean>()
  function add(board:Variant,pre?:Cast){
    const cells=boardOf(board.pieces)
    for(const {action,next:preview} of candidates(board,pre?'walk':undefined,pre?.from)){
      if(options.length&&stop())break
      const key=action.from+'-'+action.to
      if(pre&&baseline.has(key)&&(!preview.checked||baseline.get(key)))continue
      if(!pre)baseline.set(key,!!preview.checked)
      const mover=cells[action.from]!
      const sample=mover.covered?reveal(board,preview,mover):undefined
      let next=sample?.next??preview
      let bias=(sample?.bias??0)+noise()-(pre?9:0)
      const uncertain=!!sample&&board.pool.length>1
      // 没有合法应手的困毙同样获胜。揭面样本的胜势只作参考。
      let terminal=outcome(next,side)
      if(terminal===undefined&&actions(next).next().done)terminal=win
      if(terminal===undefined&&after&&!pre&&!sample&&!next.action?.before){
        const skill=bestSkill(next,level)
        if(skill){
          next=skill.next
          bias+=skill.bonus
          terminal=outcome(next,side)
        }
      }

      if(level>=2&&seen.size&&next.quiet&&seen.has(variantKey(next)))bias-=14
      const moved=next.pieces.find(p=>p.id===mover.id||p.veilId===mover.id||p.sources?.includes(mover.id))
      let risk=moved&&moved.side===side?loss(next,moved):0
      // 开局以炮换有根的底马常常帮对方出車。只降低这种平兑的偏好，
      // 保留白吃、迫击炮原地吃、换合成子、将军和达标获胜的机会。
      const target=cells[action.to]
      if(board.ply<16&&board.pieces.length>=24&&action.op==='walk'&&!preview.checked&&
        target?.kind==='horse'&&!target.extra&&[1,7,82,88].includes(target.at)&&
        moved?.at===action.to&&hasKind(mover,'cannon')&&(path(mover,action.to,cells,board.rules,board.ply)??-1)>=0&&
        loss(preview,moved)>0){
        bias-=level===0?68:level===1?32:24
      }
      if(level===1||level===2){
        for(const p of next.pieces){
          if(p.side===side&&p!==moved&&!p.covered)risk=Math.max(risk,loss(next,p))
        }
      }
      const priority=terminal===undefined?evaluate(next,side)+bias-risk*profile.safety:
        uncertain?Math.sign(terminal)*150+bias:terminal
      const opt={action,next,before:pre,bias,value:priority,terminal:terminal!==undefined}
      options.push(opt)
      if(options.length===1)report(opt)
      if(terminal===win&&!uncertain){depth=1;return opt}
    }
  }
  const instant=add(g)
  if(instant){report(instant);return result(instant)}
  // 走前借步仅在产生新落点或额外将军时参与竞争，和正常走子、合成、保留技能一起排。
  if(limits.plan&&!g.prepared&&level>=2&&!stop()){
    for(const cast of beforeChoices(g)){
      if(stop())break
      const prepared=beforeSkill(g,cast)
      if(!prepared)continue
      const finish=add(prepared,cast)
      if(finish)return result(finish)
    }
  }
  options.sort(ordered)
  let best=options[0]
  if(!best)return result()
  depth=1
  report(best)
  if(profile.depth===1||stop())return result(best)

  // 强制杀法常从弃子将军开始，静态分再低也不能被前几名挤掉。只在明棋逐一核对所有解围。
  // 有暗子或技能的后续应招可能改变局面，交给常规限时搜索，不承诺强制胜。
  if(level>=3&&!skills&&!g.pool.length){
    let work=0
    const budget=level===4?12000:2800
    function forces(board:Variant,remaining:number):boolean{
      for(const reply of candidates(board)){
        replies++
        if(++work>budget||stop())return false
        const end=outcome(reply.next,side)
        if(end===win)continue
        if(end!==undefined||remaining===0)return false
        let found=false
        for(const attack of candidates(reply.next)){
          replies++
          if(++work>budget||stop())return false
          const result=outcome(attack.next,side)
          if(result===win||result===undefined&&attack.next.checked&&forces(attack.next,remaining-2)){
            found=true
            break
          }
        }
        if(!found)return false
      }
      return true
    }
    for(let n=3;n<=profile.depth;n+=2){
      for(const opt of options){
        if(stop()||work>budget)break
        if(opt.next.checked&&!opt.terminal&&forces(opt.next,n-1)){
          depth=n
          report(opt)
          return result(opt)
        }
      }
    }
  }

  // 递进搜索。先查所有对手应手，深层优先展开吃子、将军和高分着法。被将时保留全部解围。
  function search(board:Variant,left:number,alpha:number,beta:number,ply:number):number{
    const turn=board.turn
    const cells=board.pool.length?boardOf(board.pieces):undefined
    let top=-Infinity
    const list:{next:Variant;score:number}[]=[]
    for(const {next,action} of candidates(board)){
      if(stop())return 0
      replies++
      const terminal=outcome(next,turn)
      if(terminal!==undefined){
        top=Math.max(top,terminal===0?0:Math.sign(terminal)*(win-ply))
      }else if(next.checked&&!cells?.[action.from]?.covered&&actions(next).next().done)return win-ply
      else{
        const score=evaluate(next,turn)
        if(left>1)list.push({next,score})
        else if(score>top){
          const piece=next.pieces.find(p=>p.at===action.to&&p.side===turn)
          const cost=piece&&next.capturedId!==undefined?loss(next,piece):0
          top=Math.max(top,score-cost*.85)
        }
      }
      if(top>=beta)return top
    }
    if(left>1){
      list.sort((a,b)=>b.score-a.score)
      const width=board.checked?list.length:Math.max(3,profile.width-ply)
      for(const [i,opt] of list.entries()){
        if(i>=width&&!opt.next.checked)continue
        const value=-search(opt.next,left-1,-beta,-Math.max(alpha,top),ply+1)
        if(limited)return 0
        top=Math.max(top,value)
        if(top>=beta)break
      }
    }
    return top===-Infinity?-win+ply:top
  }

  // 不让未算完的分支压过已验证的防守。完整层才会覆盖上一层结果。
  let ranked=options
  for(let d=2;d<=profile.depth;d++){
    const width=d===2?(level===2?profile.width:ranked.length):Math.max(4,profile.width-d+2)
    const batch=ranked.filter((opt,i)=>i<width||d>=3&&opt.next.checked)
    let top=-Infinity
    const scored:Option[]=[]
    for(const opt of batch){
      if(stop())break
      let value=opt.value
      if(!opt.terminal){
        // 第一轮需要准确的应手分才能筛选下一层，避免只拿到劣着的分数上界。
        value=opt.bias-search(opt.next,d-1,-Infinity,d<=3?Infinity:opt.bias-top,1)
        if(limited)break
        examined++
      }
      scored.push({...opt,value})
      if(value>top)top=value
    }
    if(!scored.length||limited&&(d>2||top<=-win+1000))break
    ranked=scored.sort(ordered)
    best=ranked[0]!
    depth=d
    report(best)
    if(best.value>win-1000||limited)break
  }
  return result(best)
}
export function chooseVariant(g:Variant,level:number){return legalSuggestion(g,analyseVariant(g,level).action)}
export function chooseBefore(g:Variant,level=2):Cast|undefined{
  if(!g.rules.flags.some(k=>k==='borrow'||k==='borrowRook'))return
  return analyseVariant(g,level,{plan:true}).before
}
