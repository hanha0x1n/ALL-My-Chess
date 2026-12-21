// v11.15 对照截图、红黑时序、跨版本回放及禁令关闭时的自主取舍。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {advance,afterSkill,begin,blank,blastWarning,plays,previewAction,variantReplay} from '../src/variant.ts'
import {analyseVariant} from '../src/variantAI.ts'
import {analyse} from '../src/tactics.ts'
import {setup} from './positions.ts'

const walk=(from:number,to:number)=>({op:'walk' as const,from,to})
const merge=(from:number,to:number)=>({op:'merge' as const,from,to})
const fixed={plan:true,ms:5000,random:()=>.5}

test('图二 既有炮线解禁不报闪击，走子实际放出的双线仍报',()=>{
  let g=begin({...blank(),flags:['openingHorse','rh','freeHorse']})
  const list=[merge(89,88),merge(0,1),walk(88,77),merge(8,7),walk(77,59),
    walk(27,36),walk(54,45),walk(29,38),walk(56,47),walk(31,40)]
  for(const a of list){
    const n=advance(g,a)!
    assert.ok(!analyse(g,n,n.ply).hits.includes('reveal'))
    g=n
  }
  assert.ok(advance(g,walk(64,1)))
  const b={...g,ply:9,pieces:setup({16:45,17:47,10:49,4:5,24:61,9:42}).pieces}
  const next=advance(b,merge(47,61))!
  assert.ok(analyse(b,next,10).hits.includes('reveal'))
})

test('黑方引信只扣红方落子，最后一次仍可吃掉炸弹，技能和回放不多扣',()=>{
  const g=begin({...blank(),flags:['bomb','shield']})
  const line=[g,advance(g,walk(54,45))!]
  line.push(afterSkill(advance(line[1]!,walk(27,36))!,{op:'bomb',from:1,to:1})!)
  const fuse=()=>line.at(-1)!.pieces.find(p=>p.at===1)?.bomb
  assert.equal(fuse(),5)
  for(const [i,a] of [walk(56,47),walk(29,38),walk(58,49),walk(31,40),walk(60,51),walk(33,42),walk(62,53),walk(35,44)].entries()){
    const n=advance(line.at(-1)!,a)!
    line.push(i===0?afterSkill(n,{op:'shield',from:47,to:47})!:n)
    assert.equal(fuse(),4-Math.floor(i/2))
  }
  const ready=line.at(-1)!
  assert.match(blastWarning(ready),/红方本手结束后自爆/)
  assert.ok(!advance(ready,walk(64,1))!.fx.some(e=>e.kind==='burst'))
  const result=advance(ready,walk(82,65))!
  assert.ok(result.fx.some(e=>e.kind==='burst'))
  assert.equal(result.stats.red.score,0)
  assert.deepEqual(variantReplay(g.rules,undefined,plays([...line,result])).at(-1),result)
})

test('自爆击中敌子归施放方计分，能在对方手结束时达标',()=>{
  const g=begin({...blank(),flags:['bomb'],goal:'twelve'})
  g.pieces=setup({4:5,20:84,11:36,16:37,27:56}).pieces
  g.stats.black.score=11
  g.pieces.find(p=>p.at===36)!.bomb=1
  const n=advance(g,walk(56,47))!
  assert.equal(n.stats.black.score,12)
  assert.equal(n.stats.red.score,0)
  assert.equal(n.winner,'black')
})

test('炸掉遮挡导致走子方送将，提前预警且可先移帅',()=>{
  const g=begin({...blank(),flags:['bomb']})
  g.pieces=setup({4:5,20:85,0:4,11:40,27:54}).pieces
  g.pieces.find(p=>p.at===40)!.bomb=1
  assert.match(blastWarning(g),/红方会被将/)
  assert.equal(previewAction(g,walk(54,45)),undefined)
  assert.ok(previewAction(g,walk(85,84)))
  g.pieces=g.pieces.map(p=>p.at===40?{...p,at:76}:p)
  assert.match(blastWarning(g),/红方将帅会被炸掉/)
})

test('旧记录可重演第六手炮打马和原引信，新建对局不能继承旧规则',()=>{
  const rules=begin({...blank(),flags:['openingHorse','bomb']}).rules
  const list=[{...walk(54,45),skill:{op:'bomb' as const,from:45,to:45}},walk(27,36),walk(56,47),walk(29,38),walk(58,49),walk(19,82)]
  const old=variantReplay(rules,undefined,list,null,true)
  assert.equal(old[2]!.pieces.find(p=>p.at===45)?.bomb,5)
  assert.equal(old.at(-1)!.ply,6)
  assert.equal(begin(old.at(-1)!.rules).rules.legacyTiming,undefined)
  assert.throws(()=>variantReplay(rules,undefined,list,null))
})

test('关闭禁令，红黑五档都避免开局炮换有根马，仍允许白吃',()=>{
  const g=begin({...blank(),flags:['freeHorse']})
  const black=advance(g,walk(54,45))!
  for(const b of [g,black,{...g,ply:10,rules:{...g.rules,flags:[...g.rules.flags,'openingHorse' as const]}}]){
    for(let level=0;level<5;level++){
      const a=analyseVariant(b,level,fixed).action!
      assert.ok(previewAction(b,a))
      assert.ok(![1,7,82,88].includes(a.to),JSON.stringify({level,a,turn:b.turn}))
    }
  }
  const loose={...g,pieces:g.pieces.filter(p=>p.at!==0)}
  assert.deepEqual(analyseVariant(loose,1,fixed).action,walk(64,1))
  const mortar=begin({...blank(),flags:['mortar']})
  assert.ok([1,7].includes(analyseVariant(mortar,2,fixed).action!.to))
})
