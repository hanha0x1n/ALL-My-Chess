// 普通对局复盘的数据层。只读取公开棋谱，统一红方视角，校验引擎主变化。
// 评分反映盘面。认输、超时、协议和棋保留真实结果，不能用它们代替引擎分数。
import {move, type Game, type Side} from './game.ts'
import type {Step} from './rules/movement.ts'
import type {Archive} from './platformTypes.ts'
import {fromUci} from './positionCode.ts'
import {notation} from './notation.ts'

export function reviewable(g:Archive){
  const r=g.record
  return !!r.end&&!r.setup&&!r.fen&&Array.isArray(r.steps)&&
    (g.ranked||!!g.side||g.opponent==='人机对战'||g.opponent==='好友联机')
}

// 单帧不可用时跳过。比如引擎只看到 FEN，可能推荐本局因长将而禁止的着法。
export class MissingScore extends Error {}
export type Analysis={
  kind:'cp'|'mate'|'result'|'missing'
  red:number
  depth?:number
  best?:Step
  line?:string[]
  pv?:Step[]
}
export function boardOnly(g:Game):Game{
  if(!g.end||!['resign','step-time','game-time','agreement'].includes(g.end))return g
  const {end,winner,...position}=g
  return position
}
export function finalScore(g:Game):Analysis|undefined{
  if(g.end)return {kind:'result',red:g.winner==='red'?1:g.winner==='black'?-1:0}
}
export function parseAnalysis(g:Game,bestmove:string,info:string):Analysis{
  const score=info.match(/\bscore (cp|mate) (-?\d+)\b/)
  const depth=Number(info.match(/\bdepth (\d+)\b/)?.[1])
  const pv=info.split(' pv ')[1]?.trim().split(/\s+/)
  if(!depth||!score||!pv||pv[0]!==bestmove||/bound /.test(info))throw new MissingScore('没有完整的皮卡鱼评分')
  const line:string[]=[]
  const steps:Step[]=[]
  let pos=g
  for(const word of pv.slice(0,8)){
    if(!/^[a-i]\d[a-i]\d$/.test(word))break
    const step=fromUci(word)
    const next=move(pos,step.from,step.to)
    if(!next)break
    steps.push(step)
    line.push(notation(pos,step))
    pos=next
  }
  if(!line.length)throw new MissingScore('引擎建议不符合本局规则')
  return {kind:score[1]==='mate'?'mate':'cp',red:Number(score[2])*(g.turn==='red'?1:-1),
    best:steps[0],line,depth,pv:steps}
}
export function scoreText(a?:Analysis){
  if(!a)return '…'
  if(a.kind==='missing')return '—'
  const side=a.red>0?'红':'黑'
  if(a.kind==='result')return a.red?side+'胜':'和棋'
  if(a.kind==='mate')return side+'杀 '+Math.abs(a.red)
  return a.red?side+'优 '+Math.abs(a.red):'均势'
}
// 图的高度压缩极端分数。失分以行棋方为准，不会把黑方改善局势记成黑方失误。
export function height(a:Analysis){
  return a.kind==='cp'?Math.tanh(a.red/450):Math.sign(a.red)
}
export function assess(side:Side,step:Step,prior?:Analysis,after?:Analysis){
  if(!prior||!after||prior.kind==='missing'||after.kind==='missing')return
  const same=prior.best?.from===step.from&&prior.best.to===step.to
  const sign=side==='red'?1:-1
  const swing=(height(prior)-height(after))*sign
  const loss=prior.kind==='cp'&&after.kind==='cp'?(prior.red-after.red)*sign:undefined
  const missed=prior.kind==='mate'&&prior.red*sign>0&&!(after.kind!=='cp'&&after.red*sign>0)
  const exposed=after.kind==='mate'&&after.red*sign<0&&!(prior.kind==='mate'&&prior.red*sign<0)
  const label=same?'首选':missed?'错过杀机':exposed?'落入杀势':
    loss!==undefined&&loss>=200?'明显失分':loss!==undefined&&loss>=80?'值得回看':'其他走法'
  const key=!same&&(missed||exposed||(loss!==undefined?loss>=80:swing>.35))
  return {label,key,missed:!same&&missed,exposed:!same&&exposed,loss:same?0:loss}
}

// 先算当前手的前后两帧，再向后扫描全局。允许用户跳转，已完成的局面不重复搜索。
export function nextIndex(done:(Analysis|undefined)[],at:number){
  if(at>0&&!done[at-1])return at-1
  if(!done[at])return at
  return done.findIndex(a=>!a)
}
