// 复盘用固定局面和可重放的皮卡鱼走法，核验五档、交换与弃子分支。
import test from 'node:test'
import assert from 'node:assert/strict'
import {start,move,type Game} from '../src/game.ts'
import {acceptance,lesson,variation} from '../src/reviewCoach.ts'
import {parseAnalysis,type Analysis} from '../src/review.ts'
import {setup,redMate} from './positions.ts'
import {samples,framesFor} from './feedbackCases.ts'
const step=(from:number,to:number)=>({from,to})
const cp=(red:number,...pv:ReturnType<typeof step>[]):Analysis=>({kind:'cp',red,best:pv[0],pv})
const startScore=cp(35,step(64,67))
const pair=(g:Game,from:number,to:number)=>[g,move(g,from,to)!]

test('普通布局分歧和常规首选都不进好差棋，绕回原位有损失才提示',()=>{
  const frames=pair(start(),54,45)
  assert.equal(lesson(frames,1,startScore,cp(-60))?.grade,'中')
  assert.equal(lesson(frames,1,cp(30,step(54,45)),cp(31))?.grade,'中')
  const line=variation(start(),'试走',[step(64,67),step(1,20),step(67,64)])
  assert.equal(lesson(line.boards,3,startScore,cp(-65))?.grade,'劣')
  assert.match(lesson(line.boards,3,startScore,cp(-65))!.reason,/慢了一拍/)
})
test('开局直接丢炮，评语、实战后果与建议可以逐手重演',()=>{
  const frames=pair(setup({0:0,16:80,25:64,29:58}),64,63)
  const text=JSON.stringify(frames)
  for(const [n,grade] of [[-85,'劣'],[-280,'差']] as const){
    const v=lesson(frames,1,startScore,cp(n,step(0,63),step(80,79)))!
    assert.equal(v.grade,grade)
    assert.match(v.reason,/吃掉我方炮/)
    assert.equal(v.lines[0]!.names.length,3)
  }
  const actual=pair(start(),64,46)
  const v=lesson(actual,1,startScore,cp(-300,step(29,38)))!
  assert.equal(v.grade,'差')
  assert.equal(v.lines[0]!.names.length,2)
  assert.equal(v.lines[1]!.boards[1]!.last!.to,67)
  assert.equal(JSON.stringify(frames),text)
})
test('挂角马单将不自动评优，同步抽車按引擎首选评 AI 或优',()=>{
  for(const [name,grade] of [['有根炮不抽，保留挂角马','中'],['挂角马可抽有根車','AI']]){
    const line=framesFor(samples.find(s=>s.name===name)!)
    const at=line.length-1
    assert.equal(lesson(line,at,cp(30,line[at]!.last!),cp(35))?.grade,grade)
    if(grade==='AI')assert.equal(lesson(line,at,cp(30),cp(25))?.grade,'优')
  }
})
test('接受弃車后马步绝杀，真实分支支持赞语，未验算时不夸弃子',()=>{
  const frames=pair(setup({16:9,17:22,20:85,24:31,27:15,28:19,29:25}),9,13)
  const a=cp(160,step(9,13)),b=cp(140)
  const pos=acceptance(frames[0]!,frames[1]!,a,b)!
  assert.deepEqual(pos.last,step(4,13))
  const v=lesson(frames,1,a,b,{pos,score:{...cp(1,step(22,29)),kind:'mate'}})!
  assert.equal(v.grade,'AI')
  assert.match(v.reason,/弃車.*直接绝杀/)
  assert.equal(v.lines[0]!.boards.at(-1)!.end,'checkmate')
  assert.doesNotMatch(lesson(frames,1,a,b)!.reason,/弃車/)
})
test('接住对方漏招的首选和普通首选分别处理，黑方用相反分值',()=>{
  const line=variation(start(),'试走',[step(64,67),step(27,36),step(67,31)])
  const a=cp(320,step(67,31)),b=cp(305)
  assert.equal(lesson(line.boards,3,a,b,undefined,cp(10,step(1,20)))?.grade,'AI')
  assert.equal(lesson(line.boards,2,cp(10,step(1,20)),a)?.grade,'差')
  assert.equal(lesson(line.boards,2,cp(10,step(1,20)),cp(100))?.grade,'中')
})
test('模拟保留七手重炮到将死，拒绝越过终局、非法后续或缺失评分',()=>{
  const a=parseAnalysis(start(),'b2e2','info depth 14 score mate 4 pv b2e2 a6a5 e2e6 i6i5 h2h4 c6c5 h4e4 a9a8')
  assert.equal(a.pv?.length,redMate.length/2)
  const v=variation(start(),'推荐',a.pv!)
  assert.equal(v.boards.at(-1)?.end,'checkmate')
  assert.equal(lesson(v.boards,1,a,{kind:'missing',red:0}),undefined)
  assert.match(lesson(v.boards,1,{...a,best:step(54,45)},cp(0))!.reason,/错过杀机/)
})
