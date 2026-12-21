// 对照 v11.13 与当前人机。用同一份开局和暗子分配交换先后手，限手未终局单独统计。
import {execFileSync} from 'node:child_process'
import {stripTypeScriptTypes} from 'node:module'
import {begin,blank,advance,afterSkill,beforeSkill,legalSuggestion} from '../src/variant.ts'
import {dealOf} from '../src/veil.ts'
import * as current from '../src/variantAI.ts'

const source=execFileSync('git',['show','224e709:web-demo/src/variantAI.ts'],{encoding:'utf8'})
const old=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)
  .replaceAll("from './","from '"+new URL('../src/',import.meta.url).href)).toString('base64'))
if(process.argv.includes('--quiz')){
 const {mate3,mate5,puzzle,forced}=await import('./variantPuzzles.ts')
 Math.random=()=>.5
 for(const ai of [old,current])for(let level=0;level<=4;level++){
  const scores=[mate3,mate5].map((set,i)=>set.filter(fen=>{
    const g=puzzle(fen),r=ai.analyseVariant(g,level,{ms:10000})
    return forced(g,r.action,i?5:3)
  }).length)
  console.log(ai===old?'v11.13':'v11.15',level,...scores)
 }
 process.exit(0)
}
const scenarios=[
  {flags:['openingHorse','freeHorse','rh']}, {veil:'camp'}, {veil:'mixed'},
  {flags:['openingHorse','mortar','borrowRook','shield','freeze','bomb','revive','rc'],goal:'twelve'}
]
function seeded(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)}
const tiers=process.argv.includes('--tiers')
const level=Number(process.argv[2]??4),limit=Number(process.argv[3]??60)
const start=Number(process.argv[4]??0),end=Number(process.argv[5]??scenarios.length)
const original=Math.random
try{
 for(const [i,setup] of scenarios.entries()){
  if(i<start||i>=end)continue
  Math.random=seeded(918+i)
  const deal=setup.veil?dealOf(begin({...blank(),...setup})):undefined
  for(const side of ['red','black']){
   let g=begin({...blank(),...setup},undefined,deal)
   const times=[[],[]],limited=[0,0],fallback=[0,0],moves=[]
   for(let j=0;j<limit&&!g.end;j++){
    Math.random=seeded(10000*i+j)
    const k=Number(g.turn===side),ai=k||tiers?current:old,difficulty=tiers&&!k?level-1:level,t=performance.now()
    const pre=!tiers&&!k?ai.chooseBefore(g):undefined
    if(pre)g=beforeSkill(g,pre)
    const r=ai.analyseVariant(g,difficulty,{plan:tiers||!!k})
    if(r.before)g=beforeSkill(g,r.before)
    if(r.limited)limited[k]++
    const a=legalSuggestion(g,r.action)
    if(a!==r.action)fallback[k]++
    const n=advance(g,a)
    if(!n)throw Error('非法行动 '+JSON.stringify(a))
    const c=ai.chooseCast(n,difficulty)
    g=c?afterSkill(n,c):n
    if(!g)throw Error('非法技能')
    times[k].push(performance.now()-t)
    moves.push([a.from,a.to,pre?.op??r.before?.op??c?.op])
   }
   console.log(JSON.stringify({i,side,level,tiers,plies:g.ply,result:!g.end?'limit':!g.winner?'draw':g.winner===side?'win':'loss',reason:g.end,limited,fallback,times,moves}))
  }
 }
}finally{Math.random=original}
