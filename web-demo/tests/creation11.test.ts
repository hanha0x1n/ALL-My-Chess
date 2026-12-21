// v9.11 组合规则回归。每组同时校验行动和棋谱结果，避免界面自判。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {groups,begin,blank,advance,afterSkill,actions,boardOf,canCast,casts,checked,path,plays,repeatCheck,variantReplay,type Flag,type Skill,type Variant} from '../src/variant.ts'
import {opening} from '../src/pieces.ts'
import {revivalPoint,revived} from '../src/variantMoves.ts'
import {analyse} from '../src/tactics.ts'
import {threats,variantHints} from '../src/boardView.ts'
import {progress} from '../src/variantGoals.ts'
import {redMate,setup} from './positions.ts'
import {toFen} from '../src/positionCode.ts'
import {Room} from '../server/match.ts'
import type {Action} from '../src/roomProtocol.ts'

const init=(...flags:Flag[])=>begin({...blank(),flags})
const run=(g:Variant,from:number,to:number)=>advance(g,{op:'walk',from,to})!
const use=(g:Variant,op:Skill,from:number,to=from)=>afterSkill(g,{op,from,to})!
const at=(g:Variant,n:number)=>g.pieces.find(p=>p.at===n)
const verify=(line:Variant[])=>assert.deepEqual(variantReplay(line[0]!.rules,undefined,plays(line)),line)
test('马腿、象眼与长斜线分别作用，八方士仍受本方九宫限制',()=>{
  assert.ok(!run(init('step'),82,75))
  assert.ok(run(init('freeHorse'),82,75))
  const s=init('freeEye')
  s.pieces=s.pieces.map(p=>p.at===56?{...p,at:75}:p)
  assert.ok(run(s,83,67))
  s.rules.flags=['diagonal']
  assert.ok(!run(s,83,67))
  s.rules.flags.push('freeEye')
  assert.ok(run(s,83,67))
  const g=init('diagonal','step','eight')
  assert.ok(run(g,83,43));assert.ok(run(g,83,74))
  assert.ok(run(g,84,75));assert.ok(!path(at(g,84)!,74,boardOf(g.pieces),g.rules))
  g.rules.flags.push('advisor')
  assert.ok(run(g,84,74))
})
test('迫击炮原地开火、可联动吃炮座，不能把炮座吃法套给普通車步',()=>{
  const g=init('mortar','blast')
  assert.equal(variantHints(g,'walk',64).has(1),true)
  const next=run(g,64,1)
  assert.equal(at(next,64)?.id,at(g,64)?.id)
  assert.ok(!at(next,1)&&!at(next,19));assert.equal(next.stats.red.score,2)
  assert.equal(analyse(g,next,1).capture,'take')
  assert.ok(at(run(g,64,65),65))
  verify([g,next])
  const m=begin({...blank(),flags:['rc','mortar'],pairs:[{from:64,to:81}]})
  assert.ok(at(run(m,81,27),81))
  const f=run(m,81,72);assert.ok(at(f,72)?.extra)
})
test('双士、士象、士马、象炮均支持两种选取顺序，双士跳转，士象过河保留象眼',()=>{
  for(const [flag,from,to,dest] of [['aa',84,86,66],['ae',83,84,74],['ha',82,84,65],['ce',64,83,67]] as const){
    const g=begin({...blank(),flags:[flag],pairs:[{from,to}]})
    assert.ok(at(g,to)?.extra)
    assert.ok(run(g,to,dest),flag)
    assert.ok(advance(init(flag),{op:'merge',from:to,to:from}))
    if(flag==='aa')assert.ok(!run(g,to,77))
    if(flag==='ae'){
      const p={...at(g,to)!,at:47}
      const b=boardOf([p])
      assert.notEqual(path(p,31,b,g.rules),undefined)
      b[39]=at(g,to)
      assert.equal(path(p,31,b,g.rules),undefined)
    }
  }
})
test('护盾拦下一次攻击，不计吃子，炮座保留，无虚假播报，过三次敌手失效',()=>{
  const g=init('shield','blast','mortar')
  const n=use(run(g,54,45),'shield',82)
  assert.ok(!threats(n,'red').has(82))
  assert.ok(!use(n,'shield',88))
  const x=run(n,19,82)
  assert.equal(x.pieces.length,32);assert.equal(x.stats.black.score,0)
  assert.ok(at(x,19)&&at(x,64)&&at(x,82)&&!at(x,82)?.shield)
  assert.equal(analyse(n,x,2).capture,undefined)
  assert.equal(x.fx[0]?.kind,'block');verify([g,n,x])
  let h=n
  for(const [a,b] of [[27,36],[56,47],[29,38],[58,49],[31,40]] as const)h=run(h,a,b)
  assert.ok(!at(h,82)?.shield)
})
test('丘比特三命、不能吃子、B 阵亡时殉情，净化解除负面状态并短暂护盾',()=>{
  const g=init('cupid','clean','freeze')
  const start=run(g,54,45)
  assert.ok(!use(start,'cupid',82,0));assert.ok(!use(start,'cupid',82,85))
  const tied=use(start,'cupid',82,88)
  const once=run(tied,19,82)
  assert.equal(at(once,82)?.lives,2)
  const twice=run(run(once,56,47),19,82)
  assert.equal(at(twice,82)?.lives,1)
  const last=run(run(twice,58,49),19,82)
  assert.equal(at(last,82)?.side,'black')
  const loss=run(tied,25,88)
  assert.ok(!at(loss,82));assert.equal(loss.grave.length,2)
  const frozen=use(run(tied,27,36),'freeze',82)
  const clean=use(run(frozen,56,47),'clean',82)
  assert.equal(at(clean,82)?.shield,1);assert.ok(!at(clean,82)?.frozen&&!at(clean,82)?.lives)
  assert.ok(!at(run(clean,29,38),82)?.shield)
  const cannon=use(start,'cupid',64,88)
  assert.ok(!run(run(cannon,27,36),64,1))
})
test('自爆随子移动，对方第五手结束后爆炸，被提前吃掉则取消',()=>{
  const g=init('bomb')
  const n=use(run(g,54,45),'bomb',82)
  const early=run(n,19,82)
  assert.ok(!early.fx.some(e=>e.kind==='burst'))
  const line=[g,n]
  for(const [a,b] of [[27,36],[82,65],[29,38],[56,47],[31,40],[58,49],[33,42],[60,51],[35,44]] as const){
    line.push(run(line.at(-1)!,a,b))
  }
  const end=line.at(-1)!
  assert.ok(!at(end,65)&&!at(end,64))
  assert.equal(end.fx[0]?.at,65)
  assert.equal(at(line.at(-2)!,65)?.bomb,1)
  verify(line)
})
test('自爆无视阵营和边线，丢将判负，两将同归判和',()=>{
  for(const [king,expected] of [[4,'black'],[67,undefined]] as const){
    const g=init('bomb','general')
    g.turn='black'
    g.pieces=setup({4:king,11:27,20:85,27:76,28:56}).pieces.map(p=>p.at===76?{...p,bomb:1}:p)
    const n=run(g,27,36)
    assert.equal(n.end,'goal');assert.equal(n.winner,expected)
    assert.equal(canCast(n),false)
  }
})
test('复活优先安全开局点并冻结，士象限位，禁止伪造复活落点',()=>{
  const g=init('revive')
  const a=run(g,54,45),b=run(a,19,82),c=run(b,56,47)
  const choice=[...casts(c,'revive')][0]!
  assert.equal(choice.id,17)
  assert.ok(!afterSkill(c,{...choice,to:55,from:55}))
  const d=afterSkill(c,choice)!
  assert.equal(at(d,choice.to)?.frozen,3);assert.equal(d.grave.length,0)
  verify([g,a,b,d])
  const rook=opening().find(p=>p.id===16)!
  const view={...g,pieces:setup({0:0}).pieces}
  assert.equal(revivalPoint(view,rook),89)
  assert.equal(revived(rook,81).frozen,5)
  assert.equal(revived(at(g,64)!,64).frozen,2)
  const full={...g,pieces:[...g.pieces,...[66,68,76].map((at,i)=>({...rook,id:400+i,at}))]}
  assert.equal(revivalPoint(full,at(g,84)!),undefined)
})
test('双車双马以阵亡记录判定，車马合成不丢車，达标直接跳过技能',()=>{
  const g=begin({...blank(),goal:'army',flags:['rh','shield'],pairs:[{from:0,to:1}]})
  assert.equal(progress(g,'red'),0)
  g.pieces=g.pieces.filter(p=>p.at!==8)
  g.grave=[opening().find(p=>p.id===8)!]
  const short=run(g,64,1)
  assert.equal(progress(short,'red'),3);assert.ok(!short.end)
  g.pieces=g.pieces.filter(p=>p.at!==7)
  g.grave.push(opening().find(p=>p.id===7)!)
  const n=run(g,64,1)
  assert.equal(progress(n,'red'),4);assert.equal(n.winner,'red');assert.ok(!canCast(n))
})
test('实走连续十二次将军胜出，重复将军点禁走，不将即归零',()=>{
  const s={...blank(),goal:'checks' as const,flags:['general'] as Flag[]}
  const fen=toFen(setup({16:30,24:44}))
  const line=[begin(s,fen)]
  const moves=[30,3,4,13,3,4,13,4,44,8,4,13,8,4,13,14,4,5,14,13,5,14,13,4,14,13,4,5,13,4,5,14,4,13,14,5,13,14,5,6,14,5,6,15,5,6]
  for(let i=0;i<moves.length;i+=2)line.push(run(line.at(-1)!,moves[i]!,moves[i+1]!))
  const last=line.at(-1)!
  assert.equal(last.winner,'red');assert.equal(progress(last,'red'),12)
  assert.deepEqual(variantReplay(s,fen,plays(line)),line)
  let g=begin(s,toFen(setup({16:30})))
  for(const [a,b] of [[30,31],[4,5],[31,32],[5,4]] as const)g=run(g,a,b)
  assert.ok(!run(g,32,31))
  assert.ok(repeatCheck(g,{op:'walk',from:32,to:31}))
  assert.equal(progress(run(g,32,33),'red'),0)
  assert.ok(![...actions(g)].some(a=>a.to===31&&a.from===32))
  assert.ok(!checked(g.pieces,'red',s))
})
test('房间五秒停表、拒绝越权和过期施法，回放与悔棋将技能和走子视为同一手',()=>{
  const r=new Room('4567',0),red=r.host,black=r.join('4567',0)
  let serial=0
  const send=(by:typeof red,a:Action,now=100)=>r.act(by,String(++serial),r.rev,a,now)
  send(red,{type:'configure',setup:{...blank(),flags:['shield','cupid','bomb']},preset:0,opening:[]})
  send(red,{type:'ready'});send(black,{type:'ready'})
  const walk:Action={type:'variant',play:{op:'walk',from:54,to:45}}
  const shield:Action={type:'skill',choice:{op:'shield',from:82,to:82}}
  assert.throws(()=>send(red,shield))
  send(red,walk,1100)
  assert.equal(r.skillUntil,6100);assert.equal(r.clock.since,null)
  assert.throws(()=>send(black,shield,1200))
  assert.throws(()=>send(black,{type:'variant',play:{op:'walk',from:27,to:36}},1300))
  send(red,shield,2100)
  assert.equal(r.clock.since,2100);assert.equal(r.clock.spent.length,1)
  assert.throws(()=>send(red,shield,2200))
  const v=r.view(black,2300)
  assert.deepEqual(variantReplay(v.setup!,v.fen,v.plays!,null).at(-1)!.pieces,v.game.pieces)
  send(red,{type:'ask',kind:'undo'},2400);send(black,{type:'answer',agree:true},2500)
  assert.equal(r.view(red,2550).plays!.length,0)
  send(red,walk,2600)
  r.tick(8000)
  assert.equal(r.skillUntil,undefined);assert.equal(r.clock.since,7600)
  assert.throws(()=>send(red,shield,8100))
})

test('28 个开关同时启用，四种目标下逐手核对双方技能、棋子身份和回放',()=>{
  const flags=groups.flatMap(g=>g.items.map(([k])=>k))
  assert.equal(flags.length,28)
  let seed=911
  function choose<T>(list:T[]){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return list[seed%list.length]!
  }
  for(const goal of ['normal','twelve','army','checks'] as const){
    const line=[begin({...blank(),flags,goal})]
    for(let i=0;i<50;i++){
      const g=line.at(-1)!
      if(g.end)break
      const options=[...actions(g)]
      const move=choose(options)
      const next=advance(g,move)!
      const skills=[...casts(next)]
      const result=(skills.length?afterSkill(next,choose(skills)):undefined)??next
      const ids=[...result.pieces,...result.grave].map(p=>p.id)
      assert.equal(new Set(ids).size,ids.length)
      assert.equal(new Set(result.pieces.map(p=>p.at)).size,result.pieces.length)
      if(!result.end)assert.ok(!checked(result.pieces,g.turn,result.rules))
      line.push(result)
    }
    verify(line)
  }
})
test('末手将死直接终局，即使仍有可用技能也不能继续',()=>{
  let g=init('shield','clean','revive')
  for(let i=0;i<redMate.length;i+=2)g=run(g,redMate[i]!,redMate[i+1]!)
  assert.equal(g.end,'checkmate')
  assert.ok(!canCast(g));assert.ok(!use(g,'shield',82))
})
test('先扣护盾再扣丘比特生命，绑定对象合成后阵亡仍触发殉情',()=>{
  const g=init('cupid','shield','rh')
  const a=use(run(g,54,45),'cupid',82,88)
  const b=use(run(run(a,27,36),56,47),'shield',82)
  const c=run(b,19,82)
  assert.equal(at(c,82)?.lives,3);assert.ok(!at(c,82)?.shield)
  const joined=advance(c,{op:'merge',from:89,to:88})!
  assert.equal(at(joined,82)?.lives,3)
  assert.ok(at(joined,88)?.sources?.includes(at(a,88)!.id))
  const captured=run(joined,25,88)
  assert.equal(at(captured,82),undefined)
  assert.equal(captured.grave.length,2)
})
