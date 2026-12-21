import {afterSkill} from '../src/variant.ts'
// 揭棋回归使用已记录的身份，从而稳定复现暗子首次行棋、误伤、连续将军和将死。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actions,advance,begin,blank,plays,variantReplay,type Play,type Variant} from '../src/variant.ts'
import {threats,variantHints} from '../src/boardView.ts'
import {analyse} from '../src/tactics.ts'
import {dealOf,trialStart} from '../src/veil.ts'
import {Room} from '../server/match.ts'
import {clocks} from '../src/localMatch.ts'
import type {Action} from '../src/roomProtocol.ts'

const camp={...blank(),veil:'camp' as const}
const mixed={...camp,veil:'mixed' as const}
const at=(v:Variant,n:number)=>v.pieces.find(p=>p.at===n)
const walk=(from:number,to:number,draw?:number,taken?:number):Play=>({op:'walk',from,to,draw,taken})
const mate=[walk(64,67,25),walk(27,36,11),walk(67,31,undefined,13),walk(35,44,15),walk(70,52,26),walk(29,38,12),walk(52,49)]
test('暗子在原位保留字样和线路，0 号位走車步，落子后只保留真实身份',()=>{
  const g=begin(camp,undefined,null)
  assert.equal(at(g,0)?.name,'車')
  assert.equal(at(g,0)?.covered,true)
  const b=advance(g,walk(54,45,27),true)!
  assert.equal(advance(b,walk(0,10)),undefined)
  assert.ok(variantHints(b,'walk',0).has(9))
  const n=advance(b,walk(0,9,1),true)!
  assert.equal(n.pool.length,28)
  assert.equal(at(n,9)?.kind,'horse')
  assert.equal(at(n,9)?.covered,undefined)
  const d=advance(n,walk(45,36),true)!
  assert.equal(advance(d,walk(9,18)),undefined)
  assert.ok(advance(d,walk(9,2,undefined,2),true))
})
test('揭棋开局暗子防守、亮灯与吃子判断使用原位棋型，试走不抽签',()=>{
  const g=begin(camp,undefined,null),copy=structuredClone(g)
  assert.equal(threats(g,'red').size,0)
  assert.ok([...actions(g,'walk',64)].some(a=>a.to===1))
  assert.ok(![...actions(g,'walk',64)].some(a=>a.to===19))
  assert.deepEqual(g,copy)
  const n=advance(g,walk(64,1,16,0),true)!
  assert.equal(n.capturedId,0)
  assert.equal(n.pool.length,28)
  assert.equal(analyse(g,n,1).capture,'take')
  assert.equal(analyse(g,n,1).main,'take')
  assert.equal(n.stats.red.score,1)
  assert.equal(at(n,1)?.kind,'rook')
})
test('吃同方暗子可误伤，明子受保护，暗位身份无重复且可回放',()=>{
  const line=variantReplay(camp,undefined,[walk(81,82,16,17),walk(0,9,0)],null)
  const n=line[1]!
  assert.match(n.note!,/误伤/)
  assert.equal(n.stats.red.score,0)
  assert.equal(n.pool.length,28)
  assert.equal(n.pieces.length,31)
  assert.equal(advance(line[2]!,walk(83,82)),undefined)
  const r=advance(line[2]!,walk(82,83,undefined,18),true)!
  assert.equal(r.pool.length,26)
  assert.deepEqual(variantReplay(camp,undefined,plays([...line,r])).at(-1),r)
  assert.equal(advance(line[0]!,walk(81,82,16,16),true),undefined)
  assert.equal(advance(line[0]!,walk(81,82,16),true),undefined)
})
test('纯揭棋按原位阵营出发，落地后可变为对方棋子，不得抽到送将身份',()=>{
  const g=begin(mixed,undefined,null)
  assert.equal(advance(g,walk(0,9)),undefined)
  const n=advance(g,walk(81,72,0),true)!
  assert.equal(at(n,72)?.side,'black')
  assert.ok(advance(n,walk(72,63)))
  assert.equal(advance(g,walk(64,67,0),true),undefined)
  assert.equal(advance(g,walk(64,67,0)),undefined)
})
test('移动两枚暗炮的完整重炮棋谱可复盘，将死后禁走且只报最高优先级',()=>{
  const escape=variantReplay(camp,undefined,mate,null).at(-1)!
  assert.ok(escape.checked && !escape.end)
  assert.ok(advance(escape,walk(4,3,undefined,3),true))
  // 两士按原位步法走出再走回，均已亮明。将不能误伤这两个明子逃脱。
  const line=[mate[0]!,walk(3,13,3),walk(54,45,27),walk(13,3),walk(45,36),walk(5,13,5),
    walk(62,53,31),walk(13,5),...mate.slice(2)]
  const h=variantReplay(camp,undefined,line)
  const n=h.at(-1)!
  assert.equal(n.end,'checkmate')
  assert.equal(analyse(h[0]!,h[1]!,1).main,undefined)
  assert.equal(analyse(h.at(-2)!,n,line.length,h.at(-3)!).main,'battery')
  assert.equal(advance(n,walk(1,20)),undefined)
  assert.deepEqual(variantReplay(camp,undefined,plays(h)),h)
})
test('暗子按原位能解将，未解将的走法不能通过，连续将军回看同方上一手',()=>{
  const h=variantReplay(camp,undefined,[...mate.slice(0,2),walk(58,49,26)],null)
  const check=h.at(-1)!
  assert.ok(check.checked)
  assert.equal(advance(check,walk(35,44)),undefined)
  assert.equal(analyse(h[2]!,check,3,h[1]!).main,'check')
  const response=advance(check,walk(2,22,0),true)!
  assert.ok(!response.checked)
  const again=advance(response,walk(67,31,undefined,1),true)!
  assert.equal(analyse(response,again,5,check).main,'again')
})
test('好友房由裁判揭开攻击方和被吃暗子，不能预选身份，协商悔棋还原身份池',()=>{
  const r=new Room('2333',0),a=r.host,b=r.join('2333',0)
  let n=0
  const send=(p:typeof a,act:Action)=>r.act(p,String(++n),r.rev,act,10*n)
  send(a,{type:'configure',setup:camp,opening:[],preset:0})
  send(a,{type:'ready'});send(b,{type:'ready'})
  for(const play of [walk(64,1,16),walk(64,1,undefined,0)])
    assert.throws(()=>send(a,{type:'variant',play}))
  send(a,{type:'variant',play:walk(64,1)})
  const view=r.view(b,90)
  assert.ok(view.plays![0]!.draw!==undefined&&view.plays![0]!.taken!==undefined)
  assert.deepEqual(variantReplay(camp,undefined,view.plays!).at(-1)?.pieces,view.game.pieces)
  send(a,{type:'ask',kind:'undo'});send(b,{type:'answer',agree:true})
  assert.equal(r.view(a,90).plays?.length,0)
  assert.equal((r.match.history[0] as Variant).pool.length,30)
  assert.equal(JSON.stringify(view).includes('"deal"'),false)
  send(a,{type:'variant',play:walk(64,1)})
  assert.deepEqual(r.view(b,120).plays,view.plays)
})
test('创造模式将死锁住双钟与步时，房间双方收到同一结算',()=>{
  const r=new Room('2333',0),a=r.host,b=r.join('2333',0)
  let n=0
  const send=(p:typeof a,act:Action)=>r.act(p,String(++n),r.rev,act,1000*n)
  send(a,{type:'configure',setup:{...blank(),flags:['advisor']},opening:[],preset:0})
  send(a,{type:'ready'});send(b,{type:'ready'})
  for(const [i,m] of mate.entries())send(i%2?b:a,{type:'variant',play:walk(m.from,m.to)})
  const result=r.view(a,11000)
  assert.equal(result.game.end,'checkmate');assert.equal(result.clock.since,null)
  assert.deepEqual(clocks(result.clock,'black',11000),clocks(r.view(b,65000).clock,'black',65000))
})
test('黑方连续将军同样报再将，首次揭开前后的棋子共用原位显示编号',()=>{
  const h=variantReplay(camp,undefined,[walk(54,45,27),walk(25,22,9),walk(62,53,31),
    walk(31,40,10),walk(87,67,16),walk(22,58,undefined,17)])
  assert.equal(at(h[2]!,22)?.veilId,at(h[1]!,25)?.id)
  assert.equal(at(h[6]!,58)?.veilId,at(h[1]!,25)?.id)
  assert.equal(analyse(h[3]!,h[4]!,4,h[2]!).main,'check')
  assert.equal(analyse(h[5]!,h[6]!,6,h[4]!).main,'again')
})
test('揭子、合成和定身不触发吃子词，己方明子不能当作暗子误伤',()=>{
  const g=begin(camp,undefined,null)
  const face=advance(g,{from:82,to:82,op:'open',draw:17},true)!
  assert.equal(analyse(g,face,1).capture,undefined)
  const normal=advance(face,walk(0,9,0),true)!
  assert.equal(advance(normal,walk(81,82)),undefined)
  const setup=begin({...blank(),flags:['rh','freeze']})
  const merged=advance(setup,{op:'merge',from:81,to:82})!
  for(const n of [merged,afterSkill(merged,{op:'freeze',from:0,to:0})!]){
    assert.equal(analyse(setup,n,1).capture,undefined)
  }
})

// 开局底牌按原位固定，防止悔棋、换落点、换揭子顺序或重连改变棋子。
test('两种揭棋均拒绝原地揭子和代揭，换落点、悔棋和续局不改底牌',()=>{
  for(const setup of [camp,mixed]){
    const g=begin(setup)
    const deck=dealOf(g)!
    assert.equal(deck.filter(i=>i!==-1).length,30)
    assert.equal(new Set(deck.filter(i=>i!==-1)).size,30)
    assert.equal(dealOf(structuredClone(g)),undefined)
    assert.ok(![...actions(g)].some(a=>a.op==='open'||a.from===a.to))
    for(const i of [0,81])assert.equal(advance(g,{op:'open',from:i,to:i}),undefined)
    const a=advance(g,walk(81,72))!
    const b=advance(g,walk(81,63))!
    const c=advance(g,walk(81,82))!
    for(const n of [a,b,c]){
      assert.equal(n.action!.draw,deck[81])
      assert.equal(dealOf(n),deck)
    }
    assert.equal(c.action!.taken,deck[82])
    const restored=variantReplay(setup,undefined,plays([g,c]),JSON.parse(JSON.stringify(deck)))
    assert.deepEqual(restored[1],c)
    assert.deepEqual(advance(restored[0]!,walk(81,82)),c)
    const other=advance(restored[0]!,walk(82,63))!
    assert.equal(other.action!.draw,deck[82])
    const duplicate=[...deck];duplicate[81]=deck[82]!
    assert.throws(()=>variantReplay(setup,undefined,[],duplicate))
    const mismatched=[...deck];[mismatched[81],mismatched[82]]=[deck[82]!,deck[81]!]
    assert.throws(()=>variantReplay(setup,undefined,plays([g,c]),mismatched))
    const branch=trialStart(g)
    assert.notEqual(dealOf(branch),deck)
    assert.equal(advance(branch,walk(81,72))!.action!.draw,advance(trialStart(g),walk(81,63))!.action!.draw)
  }
})
test('纯揭棋固定身份若导致送将，该落点无效，不能重新抽取',()=>{
  const deck=[...dealOf(begin(mixed))!]
  const old=deck.indexOf(0)
  ;[deck[old],deck[64]]=[deck[64]!,0]
  const g=begin(mixed,undefined,deck)
  assert.equal(advance(g,walk(64,67)),undefined)
  assert.equal(variantHints(g,'walk',64).has(67),false)
  assert.equal(advance(g,walk(64,63))?.action?.draw,0)
})
test('暗士、暗象被吃只按吃处理，暗面和真实身份均不触发破士破象',()=>{
  for(const id of [3,2]){
    const h=variantReplay(camp,undefined,[walk(64,1,27,id)])
    const result=analyse(h[0]!,h[1]!,1)
    assert.deepEqual(result.hits,['take'])
  }
})
test('截图复原：25 号暗炮吃 88 揭黑車，89 号红暗俥可反吃，不报捉双',()=>{
  const h=variantReplay(camp,undefined,[walk(60,51,30),walk(19,82,2,17),
    {op:'open',from:62,to:62,draw:22},walk(25,88,0,23)])
  const n=h[4]!
  assert.equal(at(n,88)?.kind,'rook')
  assert.ok(advance(n,walk(89,88)))
  assert.ok(threats(n,'red').has(88))
  assert.deepEqual(analyse(h[3]!,n,4,h[2]!).hits,['take'])
})
