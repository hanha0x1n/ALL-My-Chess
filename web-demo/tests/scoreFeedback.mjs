// 固定棋例离线复核。记录每条预测、人工标签、漏误项及两种主报排序的结果。
import { analyse, words } from '../src/tactics.ts'
import { framesFor,samples } from './feedbackCases.ts'
import { writeFileSync } from 'node:fs'
const rows=samples.map(s=>{
  const h=framesFor(s)
  const f=analyse(h.at(-2),h.at(-1),s.ply??h.length-1,h.at(-3))
  const missed=s.expected.filter(id=>!f.hits.includes(id))
  const extra=f.hits.filter(id=>!s.expected.includes(id))
  // 对照只换优先顺序，使用同一组候选。不是历史版本的实测值。
  const simple=f.capture??f.check??f.main
  return {name:s.name,steps:s.steps,position:s.initial.pieces.map(p=>[p.id,p.at]),
    labels:s.expected,predicted:f.hits,missed,extra,simple,main:f.main}
})
const count=k=>rows.reduce((n,r)=>n+r[k].length,0)
const named=rows.filter(r=>r.labels.length)
const rate=n=>(n/named.length*100).toFixed(1)+'%'
const hits=k=>named.filter(r=>r[k]===r.labels[0]).length
const stats={cases:rows.length,positive:named.length,labels:count('labels'),predicted:count('predicted'),
  missed:count('missed'),extra:count('extra'),simple:hits('simple'),priority:hits('main')}
const out=process.argv[2]
const label=key=>words[key]??'—'
const all=ids=>ids.map(label).join('、')||'—'
if(out){
  writeFileSync(out+'/逐局预测.json',JSON.stringify({stats,rows},null,2))
  const report=[
    '# 战术和杀法标注对照','',
    '固定样例共 '+rows.length+' 局，人工标注 '+count('labels')+' 项。漏判 '+count('missed')+' 项，额外误报 '+count('extra')+' 项。',
    '主项命中只统计有标签的 '+named.length+' 局。同一批候选中，吃子优先、将军其次命中 '+hits('simple')+' 局（'+rate(hits('simple'))+'），按杀法和组合战术排序命中 '+hits('main')+' 局（'+rate(hits('main'))+'）。',
    '这是固定回归集上的排序对照，不能推断真实对局准确率。两列使用相同检测器，未对旧版本重新实测。详见逐局预测.json。','',
    '| 样例 | 标注顺序 | 预测顺序 | 漏判 | 误报 | 简单排序 | 当前主项 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map(r=>['',r.name,all(r.labels),all(r.predicted),all(r.missed),all(r.extra),label(r.simple),label(r.main),''].join('|')),
  ]
  writeFileSync(out+'/战术统计.md',report.join('\n')+'\n')
}
console.log(stats)
for(const r of rows) if(r.extra.length||r.missed.length||r.main!==r.labels[0])console.log(r.name,r.labels,r.predicted)
