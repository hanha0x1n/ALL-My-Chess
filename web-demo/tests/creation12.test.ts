// v9.12 回合、借步、时限和目标的独立棋例。只用公开操作重建正式棋谱。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {afterSkill,advance,beforeSkill,begin,blank,canCast,openWindow,plays,variantReplay,type Variant,type Cast,type Skill} from '../src/variant.ts'
import {setup} from './positions.ts'
import {toFen} from '../src/positionCode.ts'
import {variantHints} from '../src/boardView.ts'
import {Room} from '../server/match.ts'
import {clocks,completeTurn,newClock,readSettings,mustReturn} from '../src/localMatch.ts'
import type {Action} from '../src/roomProtocol.ts'

const choice=(op:Skill,from:number):Cast=>({op,from,to:from})
const step=(g:Variant,from:number,to:number)=>advance(g,{op:'walk',from,to})!
const at=(g:Variant,n:number)=>g.pieces.find(p=>p.at===n)
const config=()=>({...blank(),flags:['borrow','borrowRook','shield'] as Skill[]})
for(const op of ['borrow','borrowRook'] as const){
  test(op+' 走前施放，不占手数，可以改走其他棋子，走后不能二次施法',()=>{
    const g=begin(config())
    const a=beforeSkill(g,choice(op,54))!
    assert.ok(!at(g,54)?.loan)
    assert.equal(at(a,54)?.loan?.turns,2)
    assert.ok(!beforeSkill(a,choice('borrow',56)))
    assert.ok(!beforeSkill(g,choice('shield',54)))
    assert.ok(!beforeSkill(g,choice(op,85)))
    assert.ok(!beforeSkill(g,choice(op,27)))
    const x=step(a,64,1) // 其他子仍可吃
    assert.equal(at(x,54)?.loan?.turns,1)
    assert.ok(!canCast(x))
    assert.ok(!afterSkill(x,choice('shield',54)))
    const y=step(x,27,36)
    assert.equal(at(y,54)?.loan?.turns,1)
    const to=op==='borrow'?37:55
    assert.ok(variantHints(y,'walk',54).has(to))
    const z=step(y,54,to)
    assert.ok(!at(z,to)?.loan)
    const line=[g,x,y,z]
    assert.deepEqual(variantReplay(g.rules,undefined,plays(line)),line)
    assert.ok(!advance(g,x.action!))
    assert.ok(!advance(g,{...x.action!,skill:choice('shield',54)},true))
  })
  test(op+' 走后施放，过两次己方行动未走则消失，不能借原走法吃子',()=>{
    const g=begin(config())
    const a=afterSkill(step(g,54,45),choice(op,64))!
    const b=step(a,27,36)
    assert.equal(at(b,64)?.loan?.turns,2)
    assert.ok(!step(b,64,1))
    assert.ok(!variantHints(b,'walk',64).has(1))
    const c=step(b,56,47),d=step(c,29,38)
    assert.equal(at(d,64)?.loan?.turns,1)
    const e=step(d,60,51),f=step(e,33,42)
    assert.ok(!at(f,64)?.loan)
    assert.ok(step(f,64,1))
    assert.deepEqual(variantReplay(g.rules,undefined,plays([g,a,b,c,d,e,f])).at(-1),f)
  })
  test(op+' 借步落地将军，须应将，之后不再附带借来的走法',()=>{
    const [from,to]=op==='borrow'?[38,21] as const:[45,49] as const
    const fen=toFen(setup({8:8,27:from}))
    const g=begin(config(),fen)
    const n=step(beforeSkill(g,choice(op,from))!,from,to)
    assert.ok(n.checked)
    assert.ok(!step(n,8,17))
    const done=step(n,4,5)
    assert.ok(done&&!at(done,to)?.checkAs)
    assert.deepEqual(variantReplay(g.rules,fen,plays([g,n,done])).at(-1),done)
  })
}
test('借马不能吃子救被困車，借車不能吃同列敌子',()=>{
  const g=begin(config(),toFen(setup({4:5,0:0,1:1,7:9,17:30,9:4})))
  const a=beforeSkill(step(g,30,11),choice('borrow',4))!
  assert.ok(a&&!step(a,4,11))
  const b=beforeSkill(begin(config()),choice('borrowRook',54))!
  assert.ok(b&&!step(b,54,27))
})
test('非普通模式设置默认计时，不限时时保留手数并取消超时与沙盘强退',()=>{
  assert.ok(readSettings(null).timedVariants)
  assert.equal(readSettings('{"timedVariants":false}').timedVariants,false)
  const clock=newClock(2,false,0,true)
  assert.equal(clocks(clock,'red',999999).expired,undefined)
  completeTurn(clock,999999);assert.deepEqual(clock.spent,[0])
  assert.ok(!mustReturn('black','black',clocks(clock,'black',12345678).remaining))
  assert.equal(clocks(newClock(2,false,0),'red',15000).expired,'step-time')
  assert.deepEqual(openWindow(begin(config()),'before',123,true),{phase:'before',until:undefined})
})
function room(untimed:boolean){
  const r=new Room('1234',0),a=r.host,b=r.join('1234',0)
  let id=0
  const send=(by:typeof a,op:Action,now=0)=>r.act(by,String(++id),r.rev,op,now)
  assert.throws(()=>send(a,{type:'configure',preset:1,opening:[],untimed:true}))
  send(a,{type:'configure',preset:1,setup:config(),opening:[],untimed})
  send(a,{type:'ready'});send(b,{type:'ready'})
  return {r,a,b,send}
}
test('服务器走前跳过、走后超时接对方走前超时，长时间离开按真实截止换钟',()=>{
  const {r,a,b,send}=room(false)
  assert.equal(r.skillUntil,5000)
  assert.throws(()=>send(b,{type:'skill'},100))
  assert.throws(()=>send(a,{type:'skill',choice:choice('shield',54)},150))
  send(a,{type:'skill'},200)
  send(a,{type:'variant',play:{op:'walk',from:54,to:45}},1200)
  assert.equal(r.skillUntil,6200);assert.equal(r.clock.since,null)
  r.tick(6500)
  assert.equal(r.view(b,6500).skillPhase,'before');assert.equal(r.skillUntil,11200)
  r.tick(15000)
  assert.equal(r.clock.since,11200);assert.deepEqual(r.clock.spent,[1000])
  assert.equal(r.view(a,15000).skillPhase,undefined)
})
test('不限时房间走前和走后均手动跳过，重连保留临时技能，悔棋恢复走前选择',()=>{
  const {r,a,b,send}=room(true)
  const walk:Action={type:'variant',play:{op:'walk',from:54,to:45}}
  r.tick(200000)
  assert.equal(r.view(a,200000).skillPhase,'before');assert.equal(r.skillUntil,undefined)
  assert.throws(()=>send(a,walk,200000))
  send(a,{type:'skill',choice:choice('borrowRook',54)},210000)
  assert.equal(r.view(a,220000).prepared?.op,'borrowRook')
  assert.equal(r.view(a,220000).plays?.length,0)
  send(a,walk,390000)
  assert.equal(r.view(a,390000).skillPhase,'before')
  assert.throws(()=>send(a,{type:'skill'},390001))
  send(b,{type:'skill'},500000)
  send(b,{type:'variant',play:{op:'walk',from:27,to:36}},700000)
  r.tick(900000)
  assert.equal(r.view(b,900000).skillPhase,'after')
  send(b,{type:'skill'},900000)
  send(a,{type:'skill'},900001)
  const v=r.view(a,900002)
  assert.deepEqual(variantReplay(v.setup!,v.fen,v.plays!,null).at(-1)!.pieces,v.game.pieces)
  send(a,{type:'ask',kind:'undo'},900003);send(b,{type:'answer',agree:true},900004)
  assert.equal(r.view(a,900005).skillPhase,'before')
  assert.equal(r.view(a,900005).plays?.length,0)
})
