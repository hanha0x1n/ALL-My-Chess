// v9.13 叠加棋例。用实际操作逐手校验，试走、红绿点、服务端和回放必须一致。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {actions,advance,afterSkill,begin,beforeSkill,blank,boardOf,casts,groups,path,plays,previewAction,variantReplay,type Flag,type Variant} from '../src/variant.ts'
import {homeAllowed,revivalPoint,revived} from '../src/variantMoves.ts'
import {opening,type Piece} from '../src/pieces.ts'
import {variantHints,threats} from '../src/boardView.ts'
import {Room} from '../server/match.ts'
import type {Action} from '../src/roomProtocol.ts'
import {dealOf} from '../src/veil.ts'
import {toFen} from '../src/positionCode.ts'
import {setup} from './positions.ts'
import {chooseVariant} from '../src/variantAI.ts'

const at=(g:Variant,n:number)=>g.pieces.find(p=>p.at===n)
const walk=(g:Variant,from:number,to:number)=>advance(g,{op:'walk',from,to})!
const merge=(g:Variant,from:number,to:number)=>advance(g,{op:'merge',from,to})!
const pair=(...flags:Flag[])=>begin({...blank(),flags:['aa',...flags],pairs:[{from:84,to:86},{from:5,to:3}]})
const replay=(line:Variant[])=>assert.deepEqual(variantReplay(line[0]!.rules,undefined,plays(line),dealOf(line[0]!)),line)
const cross=[[56,47],[33,42],[86,66],[3,23],[66,56],[23,33],[56,46],[33,43],[46,36],[43,53]] as const

test('阵前双士仍可在五点跳转，双方均能逐格过河，离宫不能隔空跳回',()=>{
  const g=pair('advisor')
  const line=[g]
  for(const [from,to] of cross){
    const prev=line.at(-1)!
    assert.ok(variantHints(prev,'walk',from).has(to),from+' → '+to)
    const n=walk(prev,from,to)
    assert.ok(n)
    line.push(n)
  }
  const end=line.at(-1)!
  for(const [from,to] of [[36,86],[53,3]] as const){
    const p=at(end,from)!
    assert.equal(p.name,'双士')
    assert.equal(path(p,to,boardOf(end.pieces),end.rules),undefined)
  }
  replay(line)
})
test('局内双士与八方士、士可过河独立叠加，关掉规则仍有九宫边界',()=>{
  for(const eight of [false,true])for(const free of [false,true]){
    const flags:Flag[]=['aa']
    if(eight)flags.push('eight')
    if(free)flags.push('advisor')
    const start=begin({...blank(),flags}),a=merge(start,86,84),b=walk(a,27,36)
    const v=variantHints(b,'walk',84)
    assert.ok(v.has(68))
    assert.equal(v.has(75),eight)
    assert.equal(v.has(74),free)
    assert.equal(v.has(83),false)
    const p={...at(b,84)!,at:66}
    const can=(to:number)=>path(p,to,boardOf([p]),b.rules)!==undefined
    assert.equal(can(57),eight&&free)
    assert.equal(can(56),free)
    assert.equal(can(67),eight)
    assert.equal(can(52),false)
    replay([start,a,b])
  }
})
test('双士复活遵循八方士和出宫开关，斜走限制仍然有效',()=>{
  for(const eight of [false,true])for(const free of [false,true]){
    const g=pair(),p=at(g,86)!
    if(eight)g.rules.flags.push('eight')
    if(free)g.rules.flags.push('advisor')
    const reserve=new Set([66,68,76,84,86])
    const spare=at(g,54)!
    g.pieces=g.pieces.filter(q=>q!==p).concat([...reserve].map((n,id)=>({...spare,at:n,id:500+id})))
    const loc=revivalPoint(g,p)
    assert.equal(loc!==undefined,eight||free)
    if(loc===undefined)continue
    assert.ok(homeAllowed(p,loc,g.rules))
    if(!eight)assert.equal(loc%2,0)
    if(!free)assert.ok([67,75,77].includes(loc))
  }
})
test('双方好友房校验双士过河，拒绝宫外跳转，回放和悔棋恢复原局面',()=>{
  const r=new Room('5678',0),a=r.host,b=r.join('5678',0)
  let id=0
  const send=(by:typeof a,op:Action)=>r.act(by,String(++id),r.rev,op,id)
  send(a,{type:'configure',preset:0,opening:[],setup:pair('advisor').rules})
  send(a,{type:'ready'});send(b,{type:'ready'})
  for(const [i,[from,to]] of cross.entries())send(i%2?b:a,{type:'variant',play:{op:'walk',from,to}})
  const v=r.view(b,20)
  assert.deepEqual(r.view(a,20).plays,v.plays)
  assert.deepEqual(variantReplay(v.setup!,undefined,v.plays!,null).at(-1)!.pieces,v.game.pieces)
  assert.throws(()=>send(a,{type:'variant',play:{op:'walk',from:36,to:86}}))
  send(a,{type:'ask',kind:'undo'});send(b,{type:'answer',agree:true})
  assert.equal(r.view(a,22).plays?.length,8)
})
test('双士在宫外能斜行吃子和将军，试走与亮灯相符',()=>{
  const fen=toFen(setup({4:4,20:86,19:76,21:84,7:14}))
  const g=begin({...blank(),flags:['aa','advisor'],pairs:[{from:84,to:76}]},fen)
  g.pieces=g.pieces.map(p=>p.at===76?{...p,at:22}:p)
  assert.ok(threats(g,'red').has(14))
  const n=walk(g,22,14)
  assert.equal(n.stats.red.score,1)
  assert.ok(walk(g,22,12).checked)
  const ai=chooseVariant(g,4)!
  assert.ok(advance(g,ai))
})
test('两枚原子的合法着法在七种合成后都保留，顺序和阵营不影响',()=>{
  const book=opening()
  const flags=groups.flatMap(g=>g.items.map(([key])=>key))
  for(const [name,left,right] of [['aa',3,5],['ae',3,2],['ha',1,3],['ce',2,9],['rh',0,1],['rc',0,9],['hc',1,9]] as const){
    for(const offset of [0,16])for(const swap of [false,true]){
      const p=book.find(x=>x.id===left+offset)!,q=book.find(x=>x.id===right+offset)!
      const product={...p,kind:swap?q.kind:p.kind,extra:swap?p.kind:q.kind,at:40}
      const b=boardOf([product])
      const rules={...blank(),flags}
      for(let to=0;to<90;to++){
        if([p,q].some(x=>path({...x,at:40},to,b,rules)!==undefined))
          assert.notEqual(path(product,to,b,rules),undefined,name+' → '+to)
      }
    }
  }
})

test('借步后合成不吞技能，剩余一次机会，棋谱回放能重建',()=>{
  for(const from of [84,86]){
    const g=begin({...blank(),flags:['aa','borrowRook']})
    const a=beforeSkill(g,{op:'borrowRook',from,to:from})!
    const b=merge(a,84,86)
    assert.equal(at(b,86)?.loan?.turns,1)
    const c=walk(b,27,36),d=walk(c,86,77)
    assert.ok(d&&!at(d,77)?.loan)
    replay([g,b,c,d])
  }
})
test('两个来源都借步，合成后两种走法均可用且仍受禁吃限制',()=>{
  const g=begin({...blank(),flags:['aa','borrow','borrowRook']})
  const a=afterSkill(walk(g,54,45),{op:'borrow',from:84,to:84})!
  const b=walk(a,27,36)
  const c=merge(beforeSkill(b,{op:'borrowRook',from:86,to:86})!,84,86)
  const d=walk(c,29,38)
  assert.ok(walk(d,86,69))
  const e=walk(d,86,77)
  assert.ok(e&&!at(e,77)?.loan)
  const target={...at(d,38)!,at:77}
  assert.equal(path(at(d,86)!,77,boardOf([...d.pieces,target]),d.rules),undefined)
  replay([g,a,b,c,d,e])
})
test('阵营揭棋中暗車撞盾后原地揭面，不占据被保护的目标',()=>{
  const deal=Array(90).fill(-1)
  for(const p of opening())if(p.kind!=='general')deal[p.at]=p.id
  const g=begin({...blank(),veil:'camp',flags:['shield']},undefined,deal)
  const a=afterSkill(walk(g,64,1),{op:'shield',from:1,to:1})!
  const b=walk(a,0,1)
  assert.equal(at(b,0)?.covered,undefined)
  assert.equal(at(b,0)?.id,0)
  assert.equal(at(b,1)?.id,25)
  assert.equal(at(b,1)?.shield,undefined)
  assert.equal(b.pieces.length,31)
  replay([g,a,b])
})
test('暗炮叠加迫击炮与炮吃炮座，原地揭面并核对身份',()=>{
  const deal=Array(90).fill(-1)
  for(const p of opening())if(p.kind!=='general')deal[p.at]=p.id
  const g=begin({...blank(),veil:'camp',flags:['mortar','blast']},undefined,deal)
  const a=walk(g,64,1)
  assert.equal(at(a,64)?.id,25)
  assert.ok(!at(a,1)&&!at(a,19))
  assert.equal(a.stats.red.score,2)
  replay([g,a])
})

test('定身、禁吃不会被合成绕过，净化后可重新合成并保留护盾',()=>{
  for(const op of ['freeze','mute'] as const){
    const g=begin({...blank(),flags:['aa',op,'clean']})
    const a=afterSkill(walk(g,54,45),{op,from:3,to:3})!
    assert.ok(!merge(a,3,5)&&!merge(a,5,3))
    const b=afterSkill(walk(a,27,36),{op:'clean',from:3,to:3})!
    assert.equal(at(b,3)?.shield,1)
    const c=walk(b,56,47),d=merge(c,5,3)
    assert.equal(at(d,3)?.name,'双士')
    assert.equal(at(d,3)?.shield,undefined)
    replay([g,a,b,c,d])
  }
})
test('合成继承引信、护盾和殉情关系，净化与复活不留下旧绑定',()=>{
  const g=begin({...blank(),flags:['aa','bomb','shield','clean','cupid']})
  const a=afterSkill(walk(g,54,45),{op:'bomb',from:84,to:84})!
  const b=walk(a,27,36)
  const c=afterSkill(walk(b,56,47),{op:'shield',from:86,to:86})!
  const d=walk(c,29,38)
  const e=afterSkill(merge(d,84,86),{op:'cupid',from:86,to:88})!
  const p=at(e,86)!
  assert.equal(p.bomb,3);assert.equal(p.shield,2);assert.equal(p.lives,3)
  const back=revived(p,86)
  assert.equal(back.name,'双士')
  for(const f of ['bond','lives','shield','bomb'] as const)assert.equal(back[f],undefined)
  const f=walk(e,31,40)
  const h=afterSkill(walk(f,60,51),{op:'clean',from:86,to:86})!
  assert.ok(!at(h,86)?.bond&&!at(h,86)?.bomb&&!at(h,86)?.lives)
  replay([g,a,b,c,d,e,f,h])
})
test('固定种子交叉抽测，含两类暗子、局内合成、走前走后技能与逐手回放',()=>{
  let seed=913
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  const pick=<T,>(items:T[])=>items[Math.floor(rand()*items.length)]!
  const book=opening().filter(p=>p.kind!=='general')
  const used=new Set<string>()
  for(let game=0;game<12;game++){
    const veil=(['none','camp','mixed'] as const)[game%3]!
    const flags=groups.flatMap(g=>g.items.map(([k])=>k)).filter(()=>game<3||rand()<.8)
    const s={...blank(),veil,flags}
    const deal=Array(90).fill(-1)
    const pool=[...book]
    for(const p of book){
      const q=pick(pool.filter(q=>veil==='mixed'||q.side===p.side))
      deal[p.at]=q.id
      pool.splice(pool.indexOf(q),1)
    }
    const history=[begin(s,undefined,veil==='none'?undefined:deal)]
    for(let i=0;i<32&&!history.at(-1)!.end;i++){
      let g=history.at(-1)!
      if(rand()<.4){
        const p=pick(g.pieces.filter(p=>p.side===g.turn))
        const a=beforeSkill(g,{op:rand()<.5?'borrow':'borrowRook',from:p.at,to:p.at})
        if(a)g=a
      }
      const opts=[...actions(g)]
      const merges=opts.filter(a=>a.op==='merge')
      const act=pick(merges.length&&rand()<.3?merges:opts)
      assert.ok(previewAction(g,act))
      let next=advance(g,act)!
      assert.ok(next,'game '+game+' step '+i)
      const choices=[...casts(next)]
      if(choices.length&&rand()<.8){
        const choice=pick(choices)
        const withSkill=afterSkill(next,choice)
        if(withSkill){used.add(choice.op);next=withSkill}
      }
      const all:Piece[]=[...next.pieces,...next.grave,...next.pool]
      assert.equal(new Set(all.map(q=>q.id)).size,all.length)
      assert.equal(new Set(next.pieces.map(p=>p.at)).size,next.pieces.length)
      assert.equal(next.pieces.filter(p=>p.covered).length,next.pool.length)
      history.push(next)
    }
    replay(history)
  }
  assert.equal(used.size,groups[1].items.length)
})

test('暗子被自爆波及，只有阵亡者公开身份，可复活，重放与本地保存一致',()=>{
  const deal=Array(90).fill(-1)
  for(const p of opening())if(p.kind!=='general')deal[p.at]=p.id
  const g=begin({...blank(),veil:'camp',flags:['bomb','revive']},undefined,deal)
  const a=afterSkill(walk(g,82,63),{op:'bomb',from:63,to:63})!
  const line=[g,a]
  for(const [from,to] of [[27,36],[56,47],[29,38],[58,49],[31,40],[60,51],[33,42],[62,53]] as const)
    line.push(walk(line.at(-1)!,from,to))
  const prev=line.at(-1)!
  const last={op:'walk',from:35,to:44} as const
  assert.equal(previewAction(prev,last)?.action?.burstLosses,undefined)
  const final=advance(prev,last)!
  const victims=final.action!.burstLosses!
  assert.deepEqual(victims.map(q=>q.at).sort(),[54,64])
  assert.equal(final.grave.length,3)
  assert.equal(final.pool.length,final.pieces.filter(p=>p.covered).length)
  assert.ok(!advance(prev,{...last,burstLosses:victims}))
  assert.ok(!advance(prev,{...final.action!,burstLosses:[]},true))
  line.push(final)
  const next=walk(final,88,69)
  const revival=[...casts(next,'revive')].find(c=>c.id===deal[64])!
  const restored=afterSkill(next,revival)!
  assert.equal(at(restored,revival.to)?.kind,'cannon')
  line.push(restored)
  replay(line)
  assert.deepEqual(variantReplay(g.rules,undefined,plays(line),null),line)
  const repaired=variantReplay(g.rules,undefined,plays(line))
  for(const q of victims)assert.equal(dealOf(repaired[0]!)![q.at],q.id)
})
