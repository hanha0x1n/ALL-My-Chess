// 比较普通与变体、限时中断、暗子隔离、特殊目标与实战。只在宿主执行真实落子。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {begin,blank,advance,actions,candidates,groups,legalSuggestion,previewAction} from '../src/variant.ts'
import {analyseVariant,evaluate,chooseBefore,chooseCast} from '../src/variantAI.ts'
import {redMate} from './positions.ts'
import {afterSkill,beforeSkill} from '../src/variant.ts'
import {opening} from '../src/pieces.ts'

test('同局面对比，新增合成和移除炮打马都不会修改原局面',()=>{
 const normal=begin(blank()),special=begin({...blank(),flags:['openingHorse','rh']})
 const original=JSON.stringify(special)
 const regular=[...actions(normal)],opts=[...candidates(special)]
 assert.ok(regular.some(a=>a.to===1))
 assert.ok(!opts.some(o=>o.action.to===1))
 assert.ok(opts.some(o=>o.action.op==='merge'))
 for(const {action,next} of opts)assert.deepEqual(next,previewAction(special,action))
 assert.equal(JSON.stringify(special),original)
})
test('超时或取消保留合法着法，完整搜索提供中间结果',()=>{
 const g=begin({...blank(),flags:['pawn']})
 for(const opts of [{ms:0},{cancelled:()=>true}]){
   const r=analyseVariant(g,4,opts)
   assert.ok(r.limited&&r.action&&advance(g,r.action))
 }
 const reports:unknown[]=[]
 const r=analyseVariant(g,3,{ms:3000,report:a=>reports.push(a)})
 assert.ok(r.examined&&r.replies&&reports.length>1)
 assert.deepEqual(r.action,reports.at(-1))
})
test('同样公开信息的两套底牌给出相同判断',()=>{
 const d=Array<number>(90).fill(-1)
 for(const p of opening())if(p.kind!=='general')d[p.at]=p.id
 const a=begin({...blank(),veil:'mixed'},undefined,d)
 ;[d[0],d[81]]=[d[81]!,d[0]!]
 const b=begin(a.rules,undefined,d)
 assert.deepEqual(analyseVariant(a,4,{ms:5000}).action,analyseVariant(b,4,{ms:5000}).action)
})
test('能完成重炮将死，吃第十二子即胜优先于估值',()=>{
 let g=begin({...blank(),flags:['advisor']})
 for(let i=0;i<redMate.length-2;i+=2)g=advance(g,{op:'walk',from:redMate[i]!,to:redMate[i+1]!})!
 const decision=analyseVariant(g,4,{ms:3000}).action!
 assert.equal(advance(g,decision)!.end,'checkmate')
 const h=begin({...blank(),goal:'twelve'})
 const v=evaluate(h,'red')
 h.stats.red.score=11
 assert.ok(evaluate(h,'red')>v)
 assert.equal(advance(h,analyseVariant(h,4).action!)!.winner,'red')
})
test('五档人机实战，可叠加、施法及揭面，宿主逐手复核',()=>{
 let count=0,fallback=0,limited=0,max=0,total=0
 for(const veil of ['none','camp','mixed'] as const){
   let g=begin({...blank(),veil,flags:groups.flatMap(x=>x.items.map(([k])=>k))})
   for(let i=0;i<20&&!g.end;i++){
     const pre=chooseBefore(g)
     if(pre)g=beforeSkill(g,pre)!
     const r=analyseVariant(g,i%5)
     max=Math.max(max,r.elapsed);total+=r.elapsed
     if(r.limited)limited++
     let a=r.action!
     if(!previewAction(g,a)){fallback++;a=actions(g).next().value!}
     const n=advance(g,a)
     assert.ok(n);count++
     const c=chooseCast(n)
     g=c?afterSkill(n,c)!:n
   }
 }
 console.log({count,limited,fallback,max,mean:total/count})
 assert.ok(count>=3)
})

test('纯揭棋平中炮实际翻出黑車会送将，宿主须替换公开候选',()=>{
 const deal=Array<number>(90).fill(-1)
 for(const p of opening())if(p.kind!=='general')deal[p.at]=p.id
 ;[deal[0],deal[64]]=[deal[64]!,deal[0]!]
 const g=begin({...blank(),veil:'mixed'},undefined,deal)
 const a={op:'walk' as const,from:64,to:67}
 assert.ok(previewAction({...g},a))
 assert.equal(advance(g,a),undefined)
 const legal=legalSuggestion(g,a)!
 assert.ok(legal&&advance(g,legal))
 assert.equal(legal.draw,undefined)
})
