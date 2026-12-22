// 人工标注的固定样例，包含正常开局、短棋谱、构造局面与反例。标签与识别器分开维护。
import { start, move, type Game } from '../src/game.ts'
import { fromFen } from '../src/positionCode.ts'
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
// 三张实战截图。图二飞象只解除将军，两辆車的攻击线早已存在。
// 图三被提示遮住的中路按黑马退至 31 复原，不影响两車及红马的攻击线。
const one={0:1,2:2,3:3,5:5,6:6,8:17,7:24,1:89,9:58,11:27,15:35,16:82,17:64,19:76,20:86,21:84,23:88,25:38,26:67,27:54,29:40,30:42,31:62}
const two={0:1,2:2,3:3,5:13,6:6,8:68,7:24,1:89,9:49,11:27,15:35,16:82,17:64,19:76,20:85,21:84,23:52,25:40,26:67,27:54,29:32,30:42,31:62}
const three={...two,6:22,7:31,29:33}

// 黑卒让出中线，黑車将军。红方左右炮平中均能挡将并反将，不能抹去本手的卒攻俥。
const pawnCheck='1nbakabnr/9/2P6/4r1P1P/9/9/2R1p1R2/1C5C1/9/1cBAKABc1 b - - 0 1'
// 从真实落子进入终局。闷杀图的中马受将帅照面牵制，不能跳去垫炮。
export const finishSamples:Sample[]=[
  {name:'天地炮',initial:setup({4:3,20:85,9:49,10:80,1:79,19:76,18:67,22:87},'black'),steps:[80,89],expected:['skyEarth','check']},
  {name:'海底捞月',initial:setup({4:3,20:86,0:67,16:77,11:88},'black'),steps:[88,87],expected:['moon','check']},
  {name:'拔簧马',initial:setup({4:3,20:85,0:77,1:78,19:76,21:84},'black'),steps:[77,50],expected:['springHorse','check']},
  {name:'平顶冠',initial:setup({4:3,20:85,0:77,1:65,9:40,19:84,21:86},'black'),steps:[77,76],expected:['crown','double','check']},
  caseOf('困毙',{4:3,20:85,27:22},22,13,'stalemate'),
  {name:'闷宫',initial:setup({4:3,20:85,19:84,21:76,9:73},'black'),steps:[73,82],expected:['palace','check']},
  {name:'夹车炮',initial:setup({4:3,20:85,0:73,9:82,10:74},'black'),steps:[74,83],expected:['clamp','battery','check']},
  {name:'铁门栓',initial:setup({4:3,20:85,19:76,18:67,22:83,9:40,0:79},'black'),steps:[79,88],expected:['bolt','check']},
  {name:'侧面虎',initial:setup({4:3,20:86,0:73,1:60},'black'),steps:[73,82],expected:['tiger','check']},
  {name:'钓鱼马',initial:setup({4:3,20:85,0:73,1:69},'black'),steps:[73,82],expected:['fish','check']},
  {name:'列马車',initial:setup({4:3,20:85,0:77,1:69},'black'),steps:[77,86],expected:['horseRook','fish','check']},
  {name:'闷杀',initial:setup({4:4,20:85,17:76,19:86,9:79},'black'),steps:[79,88],expected:['smother','check']},
]
export const samples:Sample[]=[
  ...finishSamples,
  {name:'拔簧马横車封路',initial:setup({4:3,20:85,0:77,1:78,19:84,21:86},'black'),steps:[77,74],expected:['springHorse','check']},
  {name:'平顶冠卒占花心',initial:setup({4:3,20:85,11:77,1:65,9:40,19:84,21:86},'black'),steps:[77,76],expected:['crown','double','check']},
  {name:'人机截图 · 黑卒闪将抽俥，红炮可以反将',initial:fromFen(pawnCheck),steps:[58,57],expected:['pinRook','check'],ply:10},
  {name:'黑卒闪将抽傌，保留红炮反将',initial:fromFen(pawnCheck.replace('2R1p','2N1p')),steps:[58,57],expected:['pinHorse','check'],ply:10},
  {name:'黑卒闪将抽炮，保留红炮反将',initial:fromFen(pawnCheck.replace('2R1p','2C1p').replace('1C5C1','1C7')),steps:[58,57],expected:['pinCannon','check'],ply:10},
  caseOf('截图一 · 两車互吃加马攻炮',one,64,47),
  {name:'截图二 · 飞象解将恢复两条旧車路',initial:setup(two,'black'),steps:[6,22],expected:[],ply:26},
  caseOf('截图三 · 两車互吃加马攻車',three,64,57),
  caseOf('俥马各自单向新攻同一炮',{16:36,17:38,9:40,4:5},38,21,'reveal'),
  line('实战对照 · 马抽有根車',[56,47,27,36,82,65,0,27,65,46,27,28,46,27,29,38,62,53,33,42,27,10,25,34,10,21],'pinRook','hook','check'),
  line('实战对照 · 炮有根只报挂角马',[...horseLine,25,34,10,21],'hook','check','reveal'),
  line('实战对照 · 炮无根报将军抽炮',[...horseLine,25,43,10,21],'pinCannon','hook','check','reveal'),
  line('左炮平中',[64,67],'center'), line('右炮平中',[70,67],'center'),
  line('三兵首手',[60,51],'fairy'), line('七兵首手',[56,47],'fairy'),
  line('马八进七',[82,65],'knight'), line('马二进三',[88,69],'knight'),
  line('相七进五',[83,67],'bishop'), line('相三进五',[87,67],'bishop'),
  line('边马不报',[82,63]), line('飞边相不报',[83,63]),
  line('第二回合起马不报',[54,45,27,36,82,65]),
  line('截图 · 兵能吃炮保俥',[54,45,25,43,81,54,43,41,64,55,41,36]),
  line('截图 · 红兵吃炮保俥只播吃',[54,45,25,43,81,54,43,41,64,55,41,36,45,36],'take'),
  line('截图 · 边炮打死有根黑車',[70,52,0,18,52,45],'trap'),
  line('边兵首手',[54,45]), line('第三手进七兵',[54,45,27,36,56,47]),
  line('第三手平中',[82,63,1,18,64,67]),
  line('红炮第一次将军',checking,'check'), line('同方再将',[...checking,4,5,49,50],'again'),
  caseOf('吃卒',{16:39,11:37},39,37,'take'),
  caseOf('吃車',{16:36,0:38},36,38,'rook'),
  caseOf('破士',{16:39,3:12},39,12,'advisor','take'),
  caseOf('破象',{20:86,16:38,2:20},38,20,'elephant','take'),
  caseOf('马踏两卒',{17:65,11:27,12:29},65,46),
  caseOf('两马能反吃攻击马，不算捉双',{17:65,1:27,7:29},65,46),
  caseOf('两炮不能反吃攻击马',{17:65,9:27,10:29},65,46,'fork'),
  caseOf('第三子能先吃攻击俥，不算捉双',{16:47,1:36,9:40,0:2},47,38),
  caseOf('黑車被中路红俥牵制，不能反吃',{16:47,1:36,0:40,24:76},47,38,'fork'),
  caseOf('一匹马有車保护',{17:65,1:27,7:29,0:2},65,46),
  caseOf('马捉马和卒',{17:65,1:27,12:29},65,46),
  caseOf('只有一卒',{17:65,11:27},65,46),
  caseOf('同线卒后有炮',{16:45,11:38,9:40},45,36),
  caseOf('远炮可以隔马反吃攻击俥，不算串打',{16:45,1:38,9:40},45,36),
  caseOf('俥串打两匹无根马',{16:45,1:38,7:40},45,36,'skewer'),
  caseOf('炮越过炮架串打马炮',{25:45,27:37,1:38,9:40},45,36,'skewer'),
  caseOf('另攻一炮同时捉双串打',{16:9,1:38,7:40,9:0},9,36,'fork','skewer'),
  caseOf('吃車兼捉双',{17:65,9:27,10:29,0:46},65,46,'fork','rook'),
  caseOf('吃車兼串打',{16:45,1:38,7:40,8:36},45,36,'skewer','rook'),
  caseOf('吃車后黑馬能走 40 到 29 解双攻，只报吃車',{16:36,27:38,1:40,7:30,0:29},38,29,'rook'),
  caseOf('黑馬移到 41 不能吃兵，吃車兼闪击',{16:36,27:38,1:41,7:30,0:29},38,29,'reveal','rook'),
  caseOf('横线 X Y Z 右侧串打',{16:53,1:42,7:40},53,44,'skewer'),
  caseOf('纵线 X Y Z 下方串打',{16:37,1:20,7:2},37,38,'skewer'),
  caseOf('纵线 Z X Y 上方串打',{16:37,1:56,7:74},37,38,'skewer'),
  caseOf('横线 X Z Y 中间捉双',{16:47,1:36,9:40},47,38,'fork'),
  caseOf('纵线 X Z Y 中间捉双',{16:37,1:20,9:56},37,38,'fork'),
  caseOf('不共线直角捉双',{16:47,1:36,9:20},47,38,'fork'),
  caseOf('炮居中但右炮能反吃，不算捉双',{25:47,1:36,9:40,27:37,28:39},47,38),
  caseOf('居中但左马有根不报',{16:47,1:36,9:40,0:0},47,38),
  caseOf('居中但炮缺一个炮架不报',{25:47,1:36,9:40,27:37},47,38),
  caseOf('串打前子有根',{16:45,1:38,9:40,0:2},45,36),
  caseOf('串打后子有根',{16:45,1:38,9:40,0:13},45,36),
  caseOf('中间隔己子',{16:45,11:38,27:39,12:40},45,36),
  caseOf('前子是己兵',{16:45,27:38,12:40},45,36),
  caseOf('兵让开俥路',{16:36,27:38,11:40},38,29),
  caseOf('只新增俥攻马',{16:36,27:38,1:40},38,29),
  caseOf('旧俥攻马不能凑闪击',{16:36,27:38,1:40,7:55,24:57},38,29),
  caseOf('黑馬 40 能吃 29 的兵并脱身，不报闪击',{16:36,27:38,1:40,7:30},38,29),
  caseOf('俥兵各新攻一马且不能反吃',{16:36,27:38,1:41,7:30},38,29,'reveal'),
  caseOf('两马互吃不能与俥凑闪击',{16:36,17:38,1:40,4:5},38,21),
  caseOf('兵后仍有挡子',{16:36,27:38,11:40,28:39},38,29),
  caseOf('吃卒兼将军抽車',{20:86,17:32,0:38,11:21},32,21,'pinRook','hook','check','take'),
  caseOf('当下马抽車，不预判移将后马被钉住',{17:32,0:38,11:21},32,21,'pinRook','hook','check','take'),
  caseOf('将军抽炮',{20:86,17:32,9:38},32,21,'pinCannon','hook','check'),
  caseOf('封马腿后将军抽马',{20:86,17:32,1:28,11:21,12:29},32,21,'pinHorse','hook','check','take'),
  // 同样是马将军，有根車可以抽，有根马炮不可抽。
  caseOf('挂角马可抽有根車',{20:86,17:32,0:38,8:36},32,21,'pinRook','hook','check'),
  caseOf('有根炮不抽，保留挂角马',{20:86,17:32,9:38,8:36},32,21,'hook','check'),
  caseOf('有根马不抽，保留挂角马',{20:86,17:32,1:28,11:21,12:29,8:27},32,21,'hook','check','take'),
  caseOf('普通马将军抽有根車',{20:86,4:3,17:31,0:37,8:36},31,20,'pinRook','check'),
  caseOf('去掉保护子可以抽車',{20:86,4:3,17:31,0:37},31,20,'pinRook','check'),
  // 40 号黑車被 76 号红俥牵制。黑将走 3 解开牵制，走 13 则仍然是假根。
  caseOf('解钉后車有根仍可用马抽車',{20:86,17:32,0:38,8:40,24:76},32,21,'pinRook','hook','check'),
  caseOf('唯一应将后仍是假根可抽車',{20:86,17:32,0:38,8:40,24:76,3:3},32,21,'pinRook','hook','check'),
  caseOf('马攻有根車应将后失根仍抽車',{20:86,4:3,17:31,0:37,8:40,24:76,3:12},31,20,'pinRook','check'),
  caseOf('马攻有根炮应将后失根仍不抽',{20:86,4:3,17:31,9:37,8:40,24:76,3:12},31,20,'check'),
  caseOf('当下炮是假根，能移将解钉仍抽炮',{20:86,17:38,9:28,8:31,24:76},38,21,'pinCannon','hook','check'),
  caseOf('唯一应将后炮仍是假根可抽',{20:86,17:38,9:28,8:31,24:76,3:3},38,21,'pinCannon','hook','check'),
  caseOf('兵将军抽有根马',{20:86,16:15,27:22,1:12,8:9},22,13,'pinHorse','check'),
  caseOf('兵将军抽有根炮',{20:86,16:15,27:22,9:12,8:9},22,13,'pinCannon','check'),
  caseOf('送兵将军不能抽马',{20:86,27:22,1:12,8:9},22,13,'check'),
  caseOf('兵让开俥路抽有根車',{20:86,16:40,27:22,0:20,8:2},22,21,'pinRook','check'),
  caseOf('炮原本已瞄准車不重复算抽車',{20:86,16:40,25:22,0:19,8:1,11:20},22,21,'check'),
  caseOf('炮让开俥路抽有根車',{20:86,16:40,25:22,0:1,8:0,7:10},22,19,'pinRook','check'),
  caseOf('炮不能换有根马',{20:86,16:40,25:22,1:1,8:0,7:10},22,19,'check'),
  caseOf('炮不能换有根炮',{20:86,16:40,25:22,9:1,8:0,7:10},22,19,'check'),
  caseOf('送俥将军不能借兵抽有根馬',{20:86,16:40,27:22,1:20,8:2,7:51},22,21,'check'),
  caseOf('送俥将军也不能抽无根炮',{20:86,16:40,27:22,9:20,7:51},22,21,'check'),
  caseOf('送俥将军不能借炮抽車',{20:86,16:40,25:22,0:1,8:0,7:10,1:51},22,19,'check'),
  caseOf('马能换掉将军俥也算亏子',{20:86,16:40,27:22,1:20,8:2,7:51,24:39},22,21,'check'),
  caseOf('马当炮架将军但黑将能吃掉抽車的马，只报将军',{25:40,17:32,0:20},32,13,'check'),
  caseOf('角車没路，黑砲能隔子吃掉红傌',{4:5,0:0,1:1,7:9,17:30,9:29,11:20},30,11),
  caseOf('新动的傌可被吃，旧傌仍攻車不重复报',{4:5,0:0,1:1,7:9,17:30,9:29,11:20,23:19},30,11),
  caseOf('14 黑車受牵制不能吃傌救角車',{4:5,0:0,1:1,7:9,17:30,8:14,24:41},30,11,'trap'),
  caseOf('不预判黑砲平到 10 蹩马腿',{4:5,0:0,1:1,7:9,17:30,9:28},30,11,'trap'),
  caseOf('不预判同伴下一手挪炮架',{4:5,0:0,1:1,7:9,25:37},37,36,'trap'),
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
  caseOf('截图 · 底线马不算钓鱼马',{0:79,8:80,2:2,3:21,4:4,16:1,24:23,17:6,20:86,27:17},1,2,'mate','check','elephant','take'),
  caseOf('钓鱼马封住中路',{16:18,17:24,20:86},18,0,'fish','check'),
  caseOf('无匹配时通用绝杀',{16:18,17:30,20:86},18,0,'mate','check'),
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
