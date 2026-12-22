// 六维图只汇总有判分的实战手，覆盖开局、残子、黑方视角、变化及缺分边界。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start,move} from '../src/game.ts'
import {lesson,variation,type Lesson} from '../src/reviewCoach.ts'
import {categories,summarize} from '../src/reviewRadar.ts'
import {setup,redMate} from './positions.ts'

const cp=(red:number)=>({kind:'cp' as const,red})
const step=(from:number,to:number)=>({from,to})
const tag=(grade:Lesson['grade'],...tags:Lesson['tags']):Pick<Lesson,'grade'|'tags'>=>({grade,tags})
function framesFor(moves:number[]){
  const frames=[start()]
  for(let i=0;i<moves.length;i+=2)frames.push(move(frames.at(-1)!,moves[i]!,moves[i+1]!)!)
  return frames
}
test('只统计实战中已判分的手，0 分和无样本分开',()=>{
  const g=framesFor([54,45,27,36])
  assert.equal(summarize(g,[]).rated,0)
  const first=summarize(g,[undefined,tag('差','开局'),undefined])
  assert.equal(first.rated,1)
  assert.equal(first.axes[0]!.score,0)
  assert.equal(first.axes[0]!.count,1)
  assert.equal(first.axes[3]!.score,undefined)
  assert.equal(summarize([start()],[undefined]).rated,0)
})
test('红黑合评一组分数，同一手可兼顾多项，优先回看失误',()=>{
  const frames=framesFor(redMate)
  const before=JSON.stringify(frames)
  const grades=[undefined,tag('中','开局'),tag('劣','开局'),tag('优','开局'),tag('差','开局'),tag('中','开局'),tag('中','开局'),tag('AI','开局','进攻')]
  const s=summarize(frames,grades)
  assert.equal(s.rated,7)
  assert.equal(s.axes[0]!.score,68)
  assert.equal(s.axes[0]!.count,7)
  assert.equal(s.axes[0]!.example?.ply,4)
  assert.equal(s.axes[1]!.score,100)
  assert.equal(s.axes[1]!.example?.ply,7)
  assert.equal(JSON.stringify(frames),before)
})
test('红方有四手进攻、黑方两手进攻，按六手等权计算',()=>{
  const r=tag('AI','进攻'),b=tag('差','进攻')
  const s=summarize(framesFor(redMate),[undefined,r,b,r,b,r,tag('优','防守'),r])
  assert.equal(s.axes[1]!.count,6)
  assert.equal(s.axes[1]!.score,67)
  assert.equal(s.axes[1]!.example?.ply,2)
})
test('布局止于第 12 手，应将和逆势防守均以走前行棋方为准',()=>{
  const played=variation(start(),'实战',[step(54,45),step(27,36)])
  assert.deepEqual(categories(12,played,undefined,cp(0),cp(0),false),['开局'])
  assert.deepEqual(categories(13,played,undefined,cp(0),cp(0),false),[])
  const black=variation(played.boards[1]!,'实战',[step(27,36)])
  assert.deepEqual(categories(14,black,undefined,cp(150),cp(120),false),['防守'])
  assert.deepEqual(categories(14,black,undefined,cp(-150),cp(-120),false),[])
  assert.deepEqual(categories(14,black,undefined,{kind:'mate',red:2},cp(0),false),['防守'])
  assert.deepEqual(categories(14,black,undefined,{kind:'mate',red:-2},cp(0),false),['进攻'])
  const g=framesFor(redMate)
  const reply=variation(g[3]!,'应将',[step(35,44)])
  const forced={...reply,boards:[{...g[3]!,checked:true},g[4]!]}
  assert.ok(categories(14,forced,undefined,cp(0),cp(0),false).includes('防守'))
})
test('复杂兑换、推荐吃马、错过杀招都能归类。推荐着法不增加实战手数',()=>{
  const played=variation(start(),'实战',[step(54,45)])
  const best=variation(start(),'推荐',[step(64,1),step(25,88),step(89,88)])
  assert.deepEqual(categories(1,played,best,cp(0),cp(0),false),['开局','战术','计算'])
  const frames=framesFor([54,45])
  const report=lesson(frames,1,{kind:'mate',red:3},cp(0))
  assert.equal(report?.grade,'差')
  assert.ok(report?.tags.includes('进攻'))
  assert.equal(summarize(frames,[undefined,report]).rated,1)
  assert.equal(lesson(frames,1,{kind:'missing',red:0},cp(0)),undefined)
})
test('特殊绝杀计入进攻与战术，残局只按走前双方車马炮总数判断',()=>{
  const g=framesFor(redMate)
  const verdict=lesson(g,7,cp(0),{kind:'result',red:1})!
  assert.deepEqual(verdict.tags,['开局','进攻','战术'])
  const few=setup({16:18,17:24,20:86,0:8,1:7})
  const line=variation(few,'实战',[step(18,0)])
  assert.ok(categories(37,line,undefined,cp(0),cp(0),false).includes('残局'))
  const five=variation(setup({16:18,17:24,20:86,0:8,1:7,7:1}),'实战',[step(18,0)])
  assert.ok(!categories(37,five,undefined,cp(0),cp(0),false).includes('残局'))
})