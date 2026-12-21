// 创造规则「开局禁炮打马」。同一条棋谱对照第 10 手和第 11 手，并检查试走、房间和回放。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actions,advance,afterSkill,begin,blank,plays,previewAction,variantReplay,type Variant,type Flag} from '../src/variant.ts'
import {blockedCannonShot} from '../src/variantMoves.ts'
import {threats,variantHints} from '../src/boardView.ts'
import {chooseVariant} from '../src/variantAI.ts'
import {tacticalBoard} from '../src/tacticalBoard.ts'
import {toFen} from '../src/positionCode.ts'
import {setup} from './positions.ts'
import {start} from '../src/game.ts'
import {Room} from '../server/match.ts'
import type {Action} from '../src/roomProtocol.ts'

const rules=(...others:Flag[])=>({...blank(),flags:['openingHorse' as const,...others]})
const walk=(from:number,to:number)=>({op:'walk' as const,from,to})
const line=[walk(54,45),walk(27,36),walk(45,36),walk(35,44),walk(62,53),walk(29,38),walk(56,47),walk(31,40),walk(60,51),walk(33,42)]
function probe(g:Variant,from:number,to:number,blocked:boolean){
  const act=walk(from,to)
  assert.equal(blockedCannonShot(g,from,to),blocked)
  assert.equal(!!advance(g,act),!blocked)
  assert.equal(!!previewAction(g,act),!blocked)
  assert.equal(variantHints(g,'walk',from).has(to),!blocked)
  assert.equal([...actions(g,'walk',from)].some(a=>a.to===to),!blocked)
  assert.equal(!!tacticalBoard(g).captureInfo(g.pieces,from,to),!blocked)
}
test('仅开启规则时生效，前五回合双方左右炮均受限，吃兵后不重新计数',()=>{
  for(const config of [blank(),{...blank(),flags:['mortar' as const]}])
    assert.ok(advance(begin(config),walk(64,1)))
  const frames=[begin(rules())]
  for(const [i,move] of line.entries()){
    const g=frames[i]!
    assert.equal(g.ply,i)
    for(const [from,to] of g.turn==='red'?[[64,1],[70,7]] as const:[[19,82],[25,88]] as const)
      probe(g,from,to,true)
    const bot=chooseVariant(g,1)!
    assert.ok(!blockedCannonShot(g,bot.from,bot.to))
    frames.push(advance(g,move)!)
  }
  const eleventh=frames[10]!
  assert.equal(eleventh.quiet,7)
  probe(eleventh,64,1,false)
  probe(eleventh,70,7,false)
  frames.push(advance(eleventh,walk(64,1))!)
  assert.deepEqual(variantReplay(rules(),undefined,plays(frames)),frames)
  probe(frames[9]!,19,82,true)
})
test('只禁隔炮座打马，允许吃其它子、用車直吃马，馬炮和車马成品按马保护',()=>{
  const m=begin(rules('mortar','blast'))
  probe(m,64,1,true)
  const g=begin({...rules('rh'),pairs:[{from:0,to:1}]})
  probe(g,64,1,true)
  const h=begin({...rules('hc'),pairs:[{from:25,to:1}]})
  probe(h,64,1,true)
  const rc={...rules('rc'),pairs:[{from:64,to:82}]}
  probe(begin(rc,toFen(setup({1:1,9:19,16:82,25:64}))),82,1,true)
  probe(begin(rc,toFen(setup({1:1,16:82,25:64}))),82,1,false)
  probe(begin(rules(),toFen(setup({0:1,9:19,25:64}))),64,1,false)
})
test('自定义黑先也从第一手开始，禁令期间无炮打马威胁灯，解除后恢复',()=>{
  const fen=toFen({...start(),turn:'black',pieces:start().pieces.filter(p=>p.id!==16)})
  const g=begin(rules(),fen)
  probe(g,19,82,true)
  assert.ok(!threats(g,'red').has(82))
  const n=variantReplay(rules(),fen,[walk(27,36),walk(54,45),walk(35,44),walk(62,53),walk(29,38),walk(56,47),walk(31,40),walk(58,49),walk(33,42),walk(60,51)]).at(-1)!
  assert.ok(threats(n,'red').has(82))
})
test('阵前合成和技能不占手，局内合成占一手，暗马以公开原位判定',()=>{
  const g=begin({...rules('aa','shield'),pairs:[{from:84,to:86}]})
  assert.equal(g.ply,0)
  const a=afterSkill(advance(g,walk(54,45))!,{op:'shield',from:45,to:45})!
  assert.equal(a.ply,1)
  assert.equal(advance(a,{op:'merge',from:3,to:5})!.ply,2)
  for(const veil of ['camp','mixed'] as const){
    const n=begin({...rules(),veil})
    assert.ok(!advance(n,walk(64,1)))
    assert.ok(!variantHints(n,'walk',64).has(1))
  }
})
test('房间拒绝伪造的炮打马，悔棋后禁令恢复',()=>{
  const r=new Room('3141',0),a=r.host,b=r.join('3141',0)
  let seq=0
  const send=(by:typeof a,op:Action)=>r.act(by,String(++seq),r.rev,op,seq)
  send(a,{type:'configure',setup:rules(),preset:0,opening:[]})
  send(a,{type:'ready'});send(b,{type:'ready'})
  for(const [i,play] of line.entries()){
    const by=i%2?b:a
    assert.throws(()=>send(by,{type:'variant',play:i%2?walk(19,82):walk(64,1)}))
    send(by,{type:'variant',play})
  }
  send(a,{type:'variant',play:walk(64,1)})
  assert.equal(r.view(a,30).plays?.length,11)
  send(b,{type:'ask',kind:'undo'});send(a,{type:'answer',agree:true})
  assert.equal(r.view(a,32).plays?.length,9)
  assert.throws(()=>send(b,{type:'variant',play:walk(19,82)}))
})
