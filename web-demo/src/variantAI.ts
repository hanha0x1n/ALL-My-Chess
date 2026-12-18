// 特殊棋局使用公开信息评估。暗子只算一次未知抽取，不试探其身份。计算在独立线程中执行。
import { actions, previewAction, type Play, type Variant } from './variant.ts'
const values={general:0,rook:90,cannon:46,horse:44,elephant:23,advisor:21,pawn:13}
function material(g:Variant){
  let total=0
  for(const p of g.pieces){
    // 暗子按原位能力估值，避免把吃掉己方暗子当成无损走法。混排时降低估值权重。
    const cost=(values[p.kind]+(p.extra?values[p.extra]:0))*(p.covered&&g.rules.veil==='mixed'?.4:1)
    const pos=4-Math.abs(p.at%9-4)
    total+=(p.side===g.turn?1:-1)*(cost*(p.frozen?.5:p.muted?.72:1)+pos*.6)
  }
  return total
}
export function chooseVariant(g:Variant,level:number){
  const start=performance.now()
  const base=material(g)
  const options:{action:Play;value:number;next?:Variant}[]=[]
  for(const action of actions(g)){
    const noise=Math.random()*[42,20,8,4,1][level]!
    if(action.op==='open'){options.push({action,value:noise+6});continue}
    const next=previewAction(g,action)!
    const won=g.rules.goal!=='normal' && next.stats[g.turn].score>=(g.rules.goal==='first'?1:3)
    const value=won?10000:noise-material(next)-base+(next.checked?7:0)+(action.op==='merge'?5:0)
    options.push({action,value,next})
  }
  options.sort((a,b)=>b.value-a.value)
  if(level>=2){
    for(const item of options.slice(0,[0,0,5,14,32][level])){
      if(!item.next||item.value>=10000)continue
      const before=material(item.next)
      let loss=0,found=false
      for(const reply of actions(item.next)){
        found=true
        if(reply.op==='open')continue
        const after=previewAction(item.next,reply)!
        loss=Math.max(loss,-material(after)-before+(after.checked?5:0))
      }
      item.value+=!found?5000:-loss*.85
      if(performance.now()-start>500)break
    }
    options.sort((a,b)=>b.value-a.value)
  }
  return options[0]?.action
}
