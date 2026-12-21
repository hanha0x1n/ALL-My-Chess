// 普通模式复盘的入口、分值、走法合法性与沙盘隔离。真实引擎另由浏览器流程验证。
import test from 'node:test'
import assert from 'node:assert/strict'
import {start,move} from '../src/game.ts'
import {sandbox,choose,current,undo} from '../src/session.ts'
import {assess,boardOnly,finalScore,MissingScore,nextIndex,parseAnalysis,reviewable,scoreText} from '../src/review.ts'
import type {Archive} from '../src/platformTypes.ts'

const red=start()
const black=move(red,64,67)!
const cp=(red:number)=>({red,kind:'cp' as const})
const step={from:54,to:45}
const info='info depth 14 seldepth 24 multipv 1 score cp 32 nodes 300 pv b2e2 b9c7 a3a4'

test('只允许三类已结束普通对局，排除双人、变体、自定义局面和缺失走法',()=>{
  const g:Archive={id:'x',played:0,opponent:'人机对战',ranked:false,record:{steps:[],end:'resign'}}
  assert.ok(reviewable(g))
  assert.ok(reviewable({...g,opponent:'好友联机'}))
  assert.ok(reviewable({...g,opponent:'小明',side:'black',ranked:true}))
  assert.ok(!reviewable({...g,opponent:'本机双人'}))
  assert.ok(!reviewable({...g,record:{...g.record,fen:'custom'}}))
  assert.ok(!reviewable({...g,record:{...g.record,setup:{} as never}}))
  assert.ok(!reviewable({...g,record:{end:'resign'}}))
})
test('皮卡鱼评分以红方为正，主变化只能包含合法着法',()=>{
  const a=parseAnalysis(red,'b2e2',info)
  assert.equal(scoreText(a),'红优 32')
  assert.equal(a.depth,14)
  assert.equal(a.line?.length,3)
  assert.equal(parseAnalysis(red,'b2e2',info.replace('b9c7','a0a9')).line?.length,1)
  assert.equal(scoreText(parseAnalysis(black,'b9c7',info.replace('b2e2 ',''))),'黑优 32')
  assert.equal(scoreText(parseAnalysis(black,'b9c7',info.replace('b2e2 ','').replace('cp 32','mate -2'))),'红杀 2')
  for(const bad of ['',info.replace('nodes','upperbound nodes'),info.replace('b2e2','b9c7')]){
    assert.throws(()=>parseAnalysis(red,'b2e2',bad),MissingScore)
  }
  assert.throws(()=>parseAnalysis(red,'b9c7',info.replace('b2e2 ','')),MissingScore)
})
test('黑方失分按反向计算，首选不因深度波动被误标为关键手',()=>{
  assert.equal(assess('black',step,cp(-30),cp(180))?.label,'明显失分')
  assert.equal(assess('red',step,cp(-30),cp(180))?.key,false)
  assert.equal(assess('red',step,cp(80),cp(0))?.key,true)
  assert.equal(assess('red',step,{...cp(250),best:step},cp(-50))?.label,'首选')
  assert.equal(assess('red',step,{kind:'mate',red:2},cp(0))?.label,'错过杀机')
  assert.equal(assess('black',step,cp(20),{kind:'mate',red:3})?.label,'落入杀势')
  assert.equal(assess('black',step,cp(20),{kind:'missing',red:0}),undefined)
})
test('认输、超时与协议和棋保留盘面，模拟可悔棋且不改写终局',()=>{
  for(const end of ['resign','game-time','step-time','agreement'] as const){
    const g={...black,end,winner:'red' as const}
    const original=JSON.stringify(g)
    const s=sandbox(boardOnly(g))
    const initial=current(s)
    assert.equal(finalScore(initial),undefined)
    assert.equal(JSON.stringify(initial),JSON.stringify(black))
    choose(s,1);assert.equal(choose(s,20),'moved')
    assert.ok(undo(s));assert.equal(current(s),initial)
    assert.equal(JSON.stringify(g),original)
  }
  assert.equal(scoreText(finalScore(boardOnly({...red,end:'checkmate',winner:'black'}))),'黑胜')
  assert.equal(scoreText(finalScore({...red,end:'repetition'})),'和棋')
})
test('跳转优先分析当前手，已评分的帧不重复算',()=>{
  assert.equal(nextIndex([undefined,undefined,undefined],2),1)
  assert.equal(nextIndex([undefined,cp(5),undefined],2),2)
  assert.equal(nextIndex([undefined,cp(5),cp(4)],2),0)
  assert.equal(nextIndex([cp(3)],0),-1)
})
