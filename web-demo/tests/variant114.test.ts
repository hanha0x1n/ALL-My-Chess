// v11.14 难度分档、公开信息、走前与走后技能、胜负条件。固定计算工作量，避免依赖机器速度。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {advance,begin,blank,beforeSkill,afterSkill,candidates,previewAction,variantKey} from '../src/variant.ts'
import {analyseVariant,chooseCast} from '../src/variantAI.ts'
import {opening} from '../src/pieces.ts'
import {mate3,mate5,puzzle,forced} from './variantPuzzles.ts'
const fixed={random:()=>.5,ms:10000}

test('入门贪吃黑马，进阶看见黑将回吃，主动保車',()=>{
 const g=puzzle('R4n3/5k3/9/9/9/1N7/5r3/9/9/3K5 w')
 const a=analyseVariant(g,0,fixed).action!,b=analyseVariant(g,1,fixed).action!
 assert.equal(a.to,5)
 const n=advance(g,a)!
 assert.ok(advance(n,{op:'walk',from:14,to:5}))
 assert.notEqual(b.to,5)
})
test('五档工作量按策略分开，大师在确定预算内继续加深',()=>{
 const g=begin({...blank(),flags:['openingHorse']})
 const results=[0,1,2,3,4].map(l=>analyseVariant(g,l,fixed))
 assert.deepEqual(results.map(r=>r.depth),[1,1,2,3,5])
 assert.ok(results[4]!.replies>results[3]!.replies&&results[3]!.replies>results[2]!.replies)
})
test('高手不能漏掉三手强杀，大师另查五手，包含弃子先将',()=>{
 for(const [level,list,plies] of [[3,mate3,3],[4,mate5,5]] as const){
   for(const fen of list){
     const g=puzzle(fen)
     assert.ok(forced(g,analyseVariant(g,level,fixed).action!,plies),fen)
   }
 }
})
test('对手再吃一子就赢，选择唯一能阻止达标的应手',()=>{
 const g=begin({...blank(),goal:'twelve'},'5k3/4n4/9/9/7N1/9/9/2R4r1/9/3K5 w')
 g.stats.black.score=11
 const safe=[...candidates(g)].filter(c=>![...candidates(c.next)].some(r=>r.next.stats.black.score>=12))
 assert.equal(safe.length,1)
 for(const l of [2,3,4])assert.deepEqual(analyseVariant(g,l,fixed).action,safe[0]!.action)
})
test('借車走空点形成绝杀，支招不能建议未借到的走法',()=>{
 const g=begin({...blank(),flags:['borrowRook']},'3k5/9/7N1/2R6/r8/9/9/9/3n5/3K5 w')
 const key=variantKey(g)
 const r=analyseVariant(g,4,{...fixed,plan:true})
 assert.equal(r.before?.op,'borrowRook')
 const n=advance(beforeSkill(g,r.before!)!,r.action!)!
 assert.equal(n.winner,'red')
 assert.equal(chooseCast(n),undefined)
 assert.equal(variantKey(g),key)
 assert.ok(advance(g,analyseVariant(g,4,fixed).action!))
})
test('走后护盾保护吃马的車，空场不浪费盾',()=>{
 const g=begin({...blank(),flags:['shield']},'R4n3/5k3/9/9/9/1N7/5r3/9/9/3K5 w')
 const n=advance(g,{op:'walk',from:0,to:5})!
 const c=chooseCast(n,4)!
 assert.equal(c?.from,5)
 const protectedGame=afterSkill(n,c)!
 const reply=previewAction(protectedGame,{op:'walk',from:14,to:5})
 assert.ok(!reply||reply.pieces.some(p=>p.side==='red'&&p.at===5))
 const quiet=begin({...blank(),flags:['shield']})
 assert.equal(chooseCast(advance(quiet,{op:'walk',from:54,to:45})!,4),undefined)
})
test('两种揭棋在底牌对调后公开决策不变，不触碰实战分配和局面',()=>{
 for(const veil of ['camp','mixed'] as const){
   const deal=Array<number>(90).fill(-1)
   for(const p of opening())if(p.kind!=='general')deal[p.at]=p.id
   const g=begin({...blank(),veil},undefined,deal)
   const target=veil==='camp'?81:0
   ;[deal[64],deal[target]]=[deal[target]!,deal[64]!]
   const h=begin(g.rules,undefined,deal)
   const text=JSON.stringify(g)
   const a=analyseVariant(g,4,fixed),b=analyseVariant(h,4,fixed)
   assert.deepEqual(a.action,b.action)
   assert.equal(a.replies,b.replies)
   assert.equal(JSON.stringify(g),text)
 }
})
