// 本局六维图只归纳已有的实战评语。推荐变化用于发现机会，不单独计手或发起搜索。
import type {Game} from './game.ts'
import type {Analysis} from './review.ts'
import type {Grade,Lesson,Variation} from './reviewCoach.ts'

export const dimensions=[
  {name:'开局',hint:'红黑双方合计前 12 手的布局质量。'},
  {name:'进攻',hint:'实战或推荐着法能将军、取胜，或皮卡鱼算出己方杀棋时的表现。'},
  {name:'战术',hint:'打出特殊杀法、抽子、捉双等战术，或实战、推荐着法能吃車马炮时的表现。'},
  {name:'残局',hint:'走前双方合计只剩 4 枚或更少的車、马、炮时的表现。'},
  {name:'计算',hint:'用复杂变化中的着法质量估算。实战或推荐变化至少 3 手，前 5 手内至少两手吃子或将军。'},
  {name:'防守',hint:'应将、面临杀棋，或走前皮卡鱼判定己方落后至少 150 分时的表现。'},
] as const
export type Dimension=typeof dimensions[number]['name']
export const points:Record<Grade,number>={'差':0,'劣':40,'中':80,'优':95,AI:100}
const major=(kind:string)=>kind==='rook'||kind==='horse'||kind==='cannon'

// 以走前行棋方为准。走丢的杀机和未吃到的大子也应进入相应样本。
export function categories(ply:number,played:Variation,best:Variation|undefined,a:Analysis,b:Analysis,tactic:boolean){
  const before=played.boards[0]!,side=before.turn,sign=side==='red'?1:-1
  const lines=best?[played,best]:[played]
  const first=lines.flatMap(line=>line.boards.slice(1,2))
  const tags:Dimension[]=[]
  if(ply<=12)tags.push('开局')
  if(first.some(g=>g.checked||g.winner===side)||[a,b].some(s=>s.kind==='mate'&&s.red*sign>0))tags.push('进攻')
  if(tactic||first.some(g=>before.pieces.some(p=>p.id===g.capturedId&&major(p.kind))))tags.push('战术')
  if(before.pieces.filter(p=>major(p.kind)).length<=4)tags.push('残局')
  if(lines.some(line=>line.boards.length>=4&&line.boards.slice(1,6).filter(g=>g.checked||g.capturedId!==undefined).length>=2))tags.push('计算')
  if(before.checked||(a.kind==='mate'&&a.red*sign<0)||(a.kind==='cp'&&a.red*sign<=-150))tags.push('防守')
  return tags
}

type Sample={ply:number;grade:Grade}
type Verdict=Pick<Lesson,'grade'|'tags'>

// 全局只有一组分数。每个维度内每手等权，不先算双方均分，也不按当前游标截断。
export function summarize(frames:readonly Game[],judgments:readonly (Verdict|undefined)[]){
  const buckets=new Map<Dimension,Sample[]>(dimensions.map(axis=>[axis.name,[]]))
  let rated=0
  for(let ply=1;ply<frames.length;ply++){
    const verdict=judgments[ply]
    if(!verdict||!frames[ply]?.last)continue
    rated++
    for(const tag of verdict.tags)buckets.get(tag)!.push({ply,grade:verdict.grade})
  }
  const axes=dimensions.map(axis=>{
    const samples=buckets.get(axis.name)!
    const count=samples.length
    const total=samples.reduce((sum,s)=>sum+points[s.grade],0)
    // 有失误先回看最低分，否则展示最高分。相同分数取较早的一手。
    const mistakes=samples.filter(s=>points[s.grade]<points.中)
    const example=mistakes.length?
      mistakes.reduce((a,b)=>points[b.grade]<points[a.grade]?b:a):
      samples.reduce<Sample|undefined>((a,b)=>!a||points[b.grade]>points[a.grade]?b:a,undefined)
    return {...axis,count,score:count?Math.round(total/count):undefined,example}
  })
  return {rated,axes}
}
