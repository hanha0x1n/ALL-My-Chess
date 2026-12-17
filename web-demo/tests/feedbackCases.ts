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
// 两局前九手相同。黑炮走 34 时隔中卒保护 28 号炮，走 43 时失去这道保护。
const horseLine=[56,47,19,28,82,65,35,44,65,46,29,38,46,27,33,42,27,10]
export const samples:Sample[]=[
  line('实战对照 · 炮有根只报挂角马',[...horseLine,25,34,10,21],'hook','check','reveal'),
  line('实战对照 · 炮无根报将军抽炮',[...horseLine,25,43,10,21],'pinCannon','hook','check','reveal'),
  line('左炮平中',[64,67],'center'), line('右炮平中',[70,67],'center'),
  line('三兵首手',[60,51],'fairy'), line('七兵首手',[56,47],'fairy'),
  line('马八进七',[82,65],'knight'), line('马二进三',[88,69],'knight'),
  line('相七进五',[83,67],'bishop'), line('相三进五',[87,67],'bishop'),
  line('边马不报',[82,63]), line('飞边相不报',[83,63]),
  line('第二回合起马不报',[54,45,27,36,82,65]),
  line('截图 · 边炮打死有根黑車',[70,52,0,18,52,45],'trap'),
  line('边兵首手',[54,45]), line('第三手进七兵',[54,45,27,36,56,47]),
  line('第三手平中',[82,63,1,18,64,67]),
  line('红炮第一次将军',checking,'check'), line('同方再将',[...checking,4,5,49,50],'again'),
  caseOf('吃卒',{16:39,11:37},39,37,'take'),
  caseOf('吃車',{16:36,0:38},36,38,'rook'),
  caseOf('破士',{16:39,3:12},39,12,'advisor','take'),
  caseOf('破象',{20:86,16:38,2:20},38,20,'elephant','take'),
  caseOf('马踏两卒',{17:65,11:27,12:29},65,46),
  caseOf('马捉两匹无根马',{17:65,1:27,7:29},65,46,'fork'),
  caseOf('一匹马有車保护',{17:65,1:27,7:29,0:2},65,46),
  caseOf('马捉马和卒',{17:65,1:27,12:29},65,46),
  caseOf('只有一卒',{17:65,11:27},65,46),
  caseOf('同线卒后有炮',{16:45,11:38,9:40},45,36),
  caseOf('俥串打无根马炮',{16:45,1:38,9:40},45,36,'skewer'),
  caseOf('炮越过炮架串打马炮',{25:45,27:37,1:38,9:40},45,36,'skewer'),
  caseOf('另攻一马同时捉双串打',{16:9,1:38,9:40,7:0},9,36,'fork','skewer'),
  caseOf('吃車兼捉双',{17:65,1:27,7:29,0:46},65,46,'fork','rook'),
  caseOf('吃車兼串打',{16:45,1:38,9:40,8:36},45,36,'skewer','rook'),
  caseOf('吃車兼闪击',{16:36,27:38,1:40,7:30,0:29},38,29,'reveal','rook'),
  caseOf('横线 X Y Z 右侧串打',{16:53,1:42,9:40},53,44,'skewer'),
  caseOf('纵线 X Y Z 下方串打',{16:37,1:20,9:2},37,38,'skewer'),
  caseOf('纵线 Z X Y 上方串打',{16:37,1:56,9:74},37,38,'skewer'),
  caseOf('横线 X Z Y 中间捉双',{16:47,1:36,9:40},47,38,'fork'),
  caseOf('纵线 X Z Y 中间捉双',{16:37,1:20,9:56},37,38,'fork'),
  caseOf('不共线直角捉双',{16:47,1:36,9:20},47,38,'fork'),
  caseOf('炮居中两侧各有炮架捉双',{25:47,1:36,9:40,27:37,28:39},47,38,'fork'),
  caseOf('居中但左马有根不报',{16:47,1:36,9:40,0:0},47,38),
  caseOf('居中但炮缺一个炮架不报',{25:47,1:36,9:40,27:37},47,38),
  caseOf('串打前子有根',{16:45,1:38,9:40,0:2},45,36),
  caseOf('串打后子有根',{16:45,1:38,9:40,0:13},45,36),
  caseOf('中间隔己子',{16:45,11:38,27:39,12:40},45,36),
  caseOf('前子是己兵',{16:45,27:38,12:40},45,36),
  caseOf('兵让开俥路',{16:36,27:38,11:40},38,29),
  caseOf('只新增俥攻马',{16:36,27:38,1:40},38,29),
  caseOf('旧俥攻马不能凑闪击',{16:36,27:38,1:40,7:55,24:57},38,29),
  caseOf('俥兵各新攻一马',{16:36,27:38,1:40,7:30},38,29,'reveal'),
  caseOf('俥马新攻同一马',{16:36,17:38,1:40,4:5},38,21,'reveal'),
  caseOf('兵后仍有挡子',{16:36,27:38,11:40,28:39},38,29),
  caseOf('吃卒兼将军抽車',{20:86,17:32,0:38,11:21},32,21,'pinRook','hook','check','take'),
  caseOf('移将后马被钉住',{17:32,0:38,11:21},32,21,'hook','check','take'),
  caseOf('将军抽炮',{20:86,17:32,9:38},32,21,'pinCannon','hook','check'),
  caseOf('封马腿后将军抽马',{20:86,17:32,1:28,11:21,12:29},32,21,'pinHorse','hook','check','take'),
  // 同一马将军，目标能合法回吃时只回退到对应将军语音。
  caseOf('有根車不抽，保留挂角马',{20:86,17:32,0:38,8:36},32,21,'hook','check'),
  caseOf('有根炮不抽，保留挂角马',{20:86,17:32,9:38,8:36},32,21,'hook','check'),
  caseOf('有根马不抽，保留挂角马',{20:86,17:32,1:28,11:21,12:29,8:27},32,21,'hook','check','take'),
  caseOf('有根車仅报普通将军',{20:86,4:3,17:31,0:37,8:36},31,20,'check'),
  caseOf('去掉保护子可以抽車',{20:86,4:3,17:31,0:37},31,20,'pinRook','check'),
  // 40 号黑車被 76 号红俥牵制。黑将走 3 解开牵制，走 13 则仍然是假根。
  caseOf('任一应将能解钉护車就不抽',{20:86,17:32,0:38,8:40,24:76},32,21,'hook','check'),
  caseOf('唯一应将后仍是假根可抽車',{20:86,17:32,0:38,8:40,24:76,3:3},32,21,'pinRook','hook','check'),
  caseOf('将军时有根即使应将后失根也不抽',{20:86,4:3,17:31,0:37,8:40,24:76,3:12},31,20,'check'),
  caseOf('角車无路',{4:5,0:0,1:1,7:9,17:30},30,11,'trap'),
  caseOf('角車可逃',{4:5,0:0,1:1,17:30},30,11),
  line('红方重炮',redMate,'battery','check'), line('黑方重炮',blackMate,'battery','check'),
  caseOf('马后炮',{20:86,17:22,25:48},48,49,'horse','check'),
  caseOf('多一个炮架',{20:86,17:22,25:48,11:40},48,49),
  caseOf('挂角马封路',{3:3,5:5,17:32,16:9},32,21,'mate','check'),
  caseOf('对角八角马',{4:5,17:21,16:17},17,8,'corner','check'),
  caseOf('对角马被蹩未成杀',{4:5,17:21,16:17,11:22,12:12},17,8,'check'),
  caseOf('俥让腿后挂角马独将',{17:21,16:12},12,9,'hook','check'),
  caseOf('炮让腿后卧槽马独将',{17:11,25:12},12,17,'stable','check'),
  caseOf('俥让腿后抽車优先于挂角马',{17:21,16:12,20:86,0:0},12,9,'pinRook','hook','check'),
  caseOf('俥让腿后俥马同将不报挂角马',{17:21,16:12,20:86},12,13,'check'),
  caseOf('俥让腿后俥马同将不报卧槽马',{17:11,16:12,20:86},12,13,'check'),
  caseOf('左卧槽马',{17:30},30,11,'stable','check'),
  caseOf('右卧槽马',{17:34},34,15,'stable','check'),
  caseOf('九宫底角将军',{4:22,17:14},14,3,'hook','check'),
  caseOf('九宫另一底角将军',{4:22,17:12},12,5,'hook','check'),
  caseOf('挂角尚能移将',{3:3,5:5,17:32},32,21,'hook','check'),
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
