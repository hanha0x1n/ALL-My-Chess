// 人工标注的固定样例，包含正常开局、短棋谱、构造局面与反例。标签与识别器分开维护。
import { start, move, type Game } from '../src/game.ts'
import { redMate, blackMate, setup } from './positions.ts'
import type { Cue } from '../src/tactics.ts'

interface Sample {name:string; initial:Game; steps:number[]; expected:Cue[]; ply?:number}
function caseOf(name:string, at:Record<number,number>, from:number, to:number, ...expected:Cue[]):Sample {
  return {name,initial:setup(at),steps:[from,to],expected,ply:25}
}
function line(name:string, steps:number[], ...expected:Cue[]):Sample {
  return {name,initial:start(),steps,expected}
}
const checking=[64,46,5,13,46,50,13,21,54,45,25,16,56,47,16,14,50,49]
export const samples:Sample[]=[
  line('左炮平中',[64,67],'center'), line('右炮平中',[70,67],'center'),
  line('三兵首手',[60,51],'fairy'), line('七兵首手',[56,47],'fairy'),
  line('边兵首手',[54,45]), line('第三手进七兵',[54,45,27,36,56,47]),
  line('第三手平中',[82,63,1,18,64,67]),
  line('红炮第一次将军',checking,'check'), line('同方再将',[...checking,4,5,49,50],'again'),
  caseOf('吃卒',{16:39,11:37},39,37,'take'),
  caseOf('吃車',{16:36,0:38},36,38,'rook'),
  caseOf('破士',{16:39,3:12},39,12,'advisor','take'),
  caseOf('破象',{20:86,16:38,2:20},38,20,'elephant','take'),
  caseOf('马踏两卒',{17:65,11:27,12:29},65,46,'fork'),
  caseOf('只有一卒',{17:65,11:27},65,46),
  caseOf('同线卒后有炮',{16:45,11:38,9:40},45,36,'skewer','fork'),
  caseOf('中间隔己子',{16:45,11:38,27:39,12:40},45,36),
  caseOf('前子是己兵',{16:45,27:38,12:40},45,36),
  caseOf('兵让开俥路',{16:36,27:38,11:40},38,29,'reveal'),
  caseOf('兵后仍有挡子',{16:36,27:38,11:40,28:39},38,29),
  caseOf('吃卒兼将军抽車',{20:86,17:32,0:38,11:21},32,21,'pinRook','check','take'),
  caseOf('移将后马被钉住',{17:32,0:38,11:21},32,21,'check','take'),
  caseOf('将军抽炮',{20:86,17:32,9:38},32,21,'pinCannon','check'),
  caseOf('封马腿后将军抽马',{20:86,17:32,1:28,11:21,12:29},32,21,'pinHorse','check','take'),
  caseOf('角車无路',{4:5,0:0,1:1,7:9,17:30},30,11,'trap'),
  caseOf('角車可逃',{4:5,0:0,1:1,17:30},30,11),
  line('红方重炮',redMate,'battery','check'), line('黑方重炮',blackMate,'battery','check'),
  caseOf('马后炮',{20:86,17:22,25:48},48,49,'horse','check'),
  caseOf('多一个炮架',{20:86,17:22,25:48,11:40},48,49),
  caseOf('挂角马封路',{3:3,5:5,17:32,16:9},32,21,'corner','check'),
  caseOf('挂角尚能移将',{3:3,5:5,17:32},32,21,'check'),
  caseOf('双車错',{20:86,16:18,24:17},18,0,'stagger','check'),
  caseOf('缺少第二車',{20:86,16:18},18,0,'check'),
  caseOf('马跳开双将',{3:3,5:5,16:40,17:22,20:86},22,11,'double','check'),
  caseOf('对面笑',{20:84,16:39,17:24},39,40,'face','check'),
  caseOf('帅换线后能逃',{20:86,16:39,17:24},39,40,'check'),
  caseOf('双車错兼对面笑',{20:84,16:39,24:14},39,40,'stagger','face','check'),
  caseOf('无匹配时通用绝杀',{16:18,17:24,20:86},18,0,'mate','check'),
]

export function framesFor(sample:Sample) {
  const history=[sample.initial]
  for (let i=0;i<sample.steps.length;i+=2) {
    const g=move(history.at(-1)!,sample.steps[i]!,sample.steps[i+1]!)
    if (!g) throw Error(sample.name+' 走子无效')
    history.push(g)
  }
  return history
}
