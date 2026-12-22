// 玩法快照回归。所有外部输入和选项都走与房间服务器相同的入口。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {threats as variantLights,variantHints} from '../src/boardView.ts'
import {afterSkill,begin,blank,actions,advance,checked,plays,variantReplay,groups,type Flag,type Op,type Variant,type Setup} from '../src/variant.ts'
import {dealOf} from '../src/veil.ts'
import {chooseVariant} from '../src/variantAI.ts'
import {drawWarning} from '../src/rules/adjudication.ts'
import {quietLine} from './positions.ts'
import {Room} from '../server/match.ts'
import type {Action} from '../src/roomProtocol.ts'
import {toFen} from '../src/positionCode.ts'
import {start} from '../src/game.ts'
const flags=groups.flatMap(g=>g.items.map(([k])=>k))
const init=(...flags:Flag[])=>begin({...blank(),flags})
const run=(g:Variant,from:number,to:number,op:Op='walk')=>advance(g,{from,to,op})!
const at=(g:Variant,n:number)=>g.pieces.find(p=>p.at===n)
test('70 回合才提示，90 回合判和时不再提示',()=>{
  const line=quietLine(180)
  for(const n of [0,139,180])assert.equal(drawWarning(line[n]!.trail),'')
  for(const n of [140,141,179])assert.match(drawWarning(line[n]!.trail),/满 90 回合判和/)
})
test('全部关闭回到普通走法，禁用项和坏配置不能混入',()=>{
  assert.ok(run(init(),64,67))
  assert.ok(!run(init(),54,55))
  assert.ok(!afterSkill(run(init('advisor'),54,45),{op:'borrow',from:45,to:45}))
  assert.ok(!afterSkill(run(init('pawn'),54,45),{op:'freeze',from:0,to:0}))
  assert.ok(!run(init('rc'),81,82,'merge'))
  for(const bad of [['pawn','pawn'],['constructor'],['missing'],null])
    assert.throws(()=>begin({...blank(),flags:bad as Flag[]}))
})
test('自由兵卒可后退、横移，士象出界仍受步型和象眼约束',()=>{
  assert.ok(run(init('pawn'),54,63));assert.ok(run(init('pawn'),54,55))
  assert.ok(run(init('advisor'),84,74));assert.ok(!run(init('pawn'),84,74))
  const setup={...blank(),flags:['elephant'] as Flag[]}
  const fen='3k5/9/9/9/9/2B6/9/9/9/4K4 w'
  assert.ok(run(begin(setup,fen),47,31))
  assert.ok(!run(begin(setup,fen.replace('9/2B','3P5/2B')),47,31))
})
test('出宫仍禁将帅照面和送将，编辑器受规则约束',()=>{
  const s={...blank(),flags:['general'] as Flag[]}
  const fen='3k5/9/9/9/9/9/9/4K4/9/9 w'
  const g=begin(s,fen)
  assert.ok(run(g,67,58));assert.ok(!run(g,67,66))
  assert.throws(()=>begin(s,fen.replace('3k5','4k4')))
  assert.throws(()=>begin(blank(),fen.replace('9/4K4','4K4/9')))
})
test('借马留两次己方行棋机会，重复施放、定身将帅均被拒绝',()=>{
  const g=init('borrow','freeze'),step=run(g,56,47)
  const n=afterSkill(step,{op:'borrow',from:54,to:54})!
  assert.ok(n);assert.equal(n.turn,'black')
  assert.ok(!afterSkill(step,{op:'freeze',from:4,to:4}))
  const red=run(n,27,36)
  assert.ok(run(red,54,37))
  const skip=run(red,58,49)
  assert.equal(at(skip,54)?.loan?.turns,1)
  assert.ok(!at(run(run(skip,29,38),60,51),54)?.loan)
  assert.ok(!afterSkill(skip,{op:'borrow',from:54,to:54}))
  assert.deepEqual(g.stats.red.used,[])
})
test('定身按敌方行动逐次减一，不能靠合成解除，悔棋与回放可还原',()=>{
  const history=[init('freeze','rh')]
  history.push(afterSkill(run(history[0]!,58,49),{op:'freeze',from:0,to:0})!)
  for(const next of [[27,36],[54,45],[29,38],[56,47],[33,42]] as const){
    const [from,to]=next
    history.push(run(history.at(-1)!,from,to))
  }
  assert.deepEqual(history.map(g=>at(g,0)?.frozen),[undefined,3,2,2,1,1,undefined])
  assert.ok(!run(history[1]!,0,1,'merge'));assert.ok(!run(history[1]!,0,9))
  assert.ok(run(run(history.at(-1)!,60,51),0,9))
  assert.deepEqual(variantReplay(history[0]!.rules,undefined,plays(history)),history)
})
test('禁吃可走空点，不得吃子或合成',()=>{
  const g=afterSkill(run(init('mute','hc'),54,45),{op:'mute',from:19,to:19})!
  assert.ok(run(g,19,20));assert.ok(!run(g,19,82));assert.ok(!run(g,19,1,'merge'))
})
test('阵前最多三对，成品保留来源且不再合成，局内可留炮位并交出行棋权',()=>{
  const pairs=[{from:81,to:82},{from:70,to:89},{from:64,to:88}]
  const g=begin({...blank(),flags,pairs})
  assert.equal(g.pieces.length,29);assert.equal(g.stats.red.merges,3)
  assert.equal(new Set(g.pieces.flatMap(p=>p.sources??[p.id])).size,32)
  assert.throws(()=>begin({...blank(),flags,pairs:[{from:81,to:64}]}))
  assert.throws(()=>begin({...blank(),flags,pairs:[pairs[0]!,{from:82,to:89}]}))
  const live=run(init('rc'),81,64,'merge')
  assert.equal(live.turn,'black');assert.equal(at(live,64)?.extra,'rook')
})
test('三类成品可分别使用两种走法',()=>{
  for(const [k,from,to,a,b] of [['rh',81,82,73,63],['hc',64,82,1,63],['rc',64,81,27,72]] as const){
    const g=begin({...blank(),flags:[k],pairs:[{from,to}]})
    assert.ok(run(g,to,a),k+' '+a);assert.ok(run(g,to,b),k+' '+b)
  }
})
test('炮吃炮座计两子，第十二子达标后锁定终局',()=>{
  const start=begin({...blank(),flags:['blast'],goal:'twelve'})
  const n=run(start,64,1)
  assert.equal(n.stats.red.score,2);assert.ok(!at(n,19));assert.ok(!n.end)
  start.stats.red.score=8
  assert.ok(!run(start,64,1).end)
  start.stats.red.score=10
  const g=run(start,64,1)
  assert.equal(g.end,'goal');assert.equal(g.winner,'red')
  assert.ok(!run(g,27,36))
})
test('两类揭棋只记录已经翻出的身份，不能指定结果，沙盘不改变实战',()=>{
  for(const veil of ['camp','mixed'] as const){
    const g=begin({...blank(),veil})
    assert.equal(g.pool.length,30)
    assert.equal([...actions(g,'open')].length,0)
    assert.ok(!advance(g,{op:'open',from:81,to:81,draw:16}))
    const n=run(g,81,72)
    assert.equal(n.pool.length,29);assert.ok(!at(n,72)!.covered)
    if(veil==='camp')assert.equal(at(n,72)!.side,'red')
    assert.deepEqual(variantReplay(g.rules,undefined,plays([g,n])),[g,n])
    assert.ok(at(g,81)!.covered)
    assert.throws(()=>variantReplay(g.rules,undefined,[{op:'open',from:81,to:81}]))
  }
})
test('不同棋力在创造和纯揭棋中均输出合法行动，不能预知身份',()=>{
  for(const g of [begin({...blank(),veil:'mixed'}),init(...flags)]){
    for(let level=0;level<5;level++){
      const a=chooseVariant(g,level)!
      assert.ok(a&&advance(g,a));assert.equal(a.draw,undefined)
    }
  }
})
test('房间服务校验模式、轮次和揭棋，协商悔棋后恢复暗子，再战换边',()=>{
  const room=new Room('0034',0)
  const a=room.host,b=room.join('0034',0)
  let serial=0
  const send=(by:typeof a,op:Action)=>room.act(by,String(++serial),room.rev,op,100+serial)
  send(a,{type:'configure',setup:{...blank(),veil:'camp'},opening:[],preset:1})
  for(const p of [a,b])send(p,{type:'ready'})
  const play={from:64,to:67,op:'walk' as const}
  assert.throws(()=>send(a,{type:'variant',play:{op:'open',from:64,to:64}}))
  assert.throws(()=>send(a,{type:'move',from:64,to:67}))
  assert.throws(()=>send(b,{type:'variant',play}))
  assert.throws(()=>send(a,{type:'variant',play:{...play,draw:16}}))
  send(a,{type:'variant',play})
  const r=room.view(b,200)
  assert.ok(!('pool' in r.game));assert.equal(r.plays?.length,1)
  assert.deepEqual(variantReplay(r.setup!,undefined,r.plays!).at(-1)?.pieces,r.game.pieces)
  send(a,{type:'ask',kind:'undo'});send(b,{type:'answer',agree:true})
  assert.equal(room.view(a,200).plays!.length,0)
  send(b,{type:'resign'})
  for(const p of [a,b])send(p,{type:'rematch'})
  assert.equal(room.view(a,201).side,'black')
  assert.equal(room.view(a,201).setup?.veil,'camp')
})
test('房间自定义黑先，校验合成和技能，双方看到相同记录',()=>{
  const r=new Room('0123',0),a=r.host,b=r.join('0123',0)
  let n=0
  const send=(by:typeof a,op:Action)=>r.act(by,String(++n),r.rev,op,100+n)
  send(a,{type:'configure',setup:{...blank(),flags},fen:toFen({...start(),turn:'black'}),opening:[],preset:0})
  for(const p of [a,b])send(p,{type:'ready'})
  send(b,{type:'skill'})
  send(b,{type:'variant',play:{op:'merge',from:0,to:1}})
  send(b,{type:'skill'})
  send(a,{type:'skill'})
  send(a,{type:'variant',play:{op:'walk',from:54,to:45}})
  send(a,{type:'skill',choice:{op:'freeze',from:1,to:1}})
  send(b,{type:'skill'})
  assert.throws(()=>send(b,{type:'variant',play:{op:'walk',from:1,to:10}}))
  assert.deepEqual(r.view(a,200).plays,r.view(b,200).plays)
})
test('混合开关随机对局，逐手检查唯一编号、位置、将帅安全及复盘',()=>{
  let seed=2351
  const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
  for(let i=0;i<15;i++){
    const s:Setup={...blank(),flags:flags.filter(()=>rnd()<.6),veil:i%3===1?'mixed':i%3===2?'camp':'none'}
    const history=[begin(s)]
    for(let j=0;j<32&&!history.at(-1)!.end;j++){
      const g=history.at(-1)!,opts=[...actions(g)]
      const next=advance(g,opts[Math.floor(rnd()*opts.length)]!)!
      assert.ok(next)
      assert.equal(new Set(next.pieces.map(p=>p.at)).size,next.pieces.length)
      assert.equal(new Set(next.pieces.map(p=>p.id)).size,next.pieces.length)
      assert.ok(!checked(next.pieces,g.turn,s))
      history.push(next)
    }
    // 完整本地存档要复用开局底牌，否则暗子揭开后能否应将可能不同。
    assert.deepEqual(variantReplay(s,undefined,plays(history),dealOf(history[0]!)),history)
  }
})

test('变体风险提示考虑回吃、定身、禁吃和己方视角',()=>{
  const s={...blank(),flags:['freeze','mute'] as Flag[]}
  const g=begin(s,'3k5/9/9/9/9/9/9/9/r7R/4K4 w')
  assert.equal(variantLights(g,'red').get(80),'danger')
  assert.equal(variantLights(g,'black').get(80),'opportunity')
  assert.equal(variantHints(g,'walk',80).get(79),'risky')
  for(const op of ['freeze','mute'] as const){
    const n=afterSkill(run(g,85,86),{op,from:72,to:72})!
    assert.equal(variantLights(n,'red').get(80),undefined)
  }
})
test('阵营揭棋恢复与纯揭棋异色归属，已翻暗子不可重复抽取',()=>{
  const g=begin({...blank(),veil:'mixed'},undefined,null)
  const n=advance(g,{op:'open',from:81,to:81,draw:0},true)!
  assert.equal(at(n,81)?.side,'black')
  assert.ok(run(n,81,72))
  assert.ok(!advance(n,{op:'open',from:82,to:82,draw:0},true))
})

test('网页五档搜索深度与 Android 原生入口允许值保持一致',async()=>{
  const {readFileSync}=await import('node:fs')
  const text=(file:string)=>readFileSync(new URL('../'+file,import.meta.url),'utf8')
  const java=text('android/app/src/main/java/com/allmychess/demo/PikafishPlugin.java')
  const depths=JSON.parse(text('src/engine.ts').match(/const depths=(\[.*?\])/)![1]!)
  assert.deepEqual(depths,[2,5,9,14,20])
  assert.deepEqual([...java.matchAll(/depth!=(\d+)/g)].map(m=>Number(m[1])),depths)
})
