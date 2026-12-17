// 优先级、开关、镜像与所有人工标注逐局核对。识别过程不得写回棋局。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyse, findFinishes, voiceCue, type Cue } from '../src/tactics.ts'
import { inCheck, opposite } from '../src/rules/movement.ts'
import { framesFor, samples } from './feedbackCases.ts'
import { move } from '../src/game.ts'

for (const sample of samples) test('战术 · '+sample.name,()=>{
  const history=framesFor(sample)
  const g=history.at(-1)!, prev=history.at(-2)!
  const old=JSON.stringify(history)
  assert.equal(inCheck(prev.pieces,g.turn),false)
  const result=analyse(prev,g,sample.ply ?? history.length-1,history.at(-3))
  assert.deepEqual(result.hits,sample.expected)
  assert.equal(result.main,sample.expected[0])
  assert.equal(voiceCue(result,true),sample.expected[0])
  const basics=['check','again','rook','advisor','elephant','take']
  assert.equal(voiceCue(result,false),sample.expected.find(id=>basics.includes(id)))
  assert.equal(JSON.stringify(history),old)
  if (g.end==='checkmate') {
    // 镜像后用实际的最后一步重新走出将死，不手工指定胜方。
    for (const turnOver of [true,false]) {
      const reflect=(at:number)=>turnOver ? 89-at : Math.floor(at/9)*9+8-at%9
      const mirror=move({
        turn:turnOver ? opposite(prev.turn) : prev.turn,
        pieces:prev.pieces.map(p=>({...p,side:turnOver?opposite(p.side):p.side,at:reflect(p.at)}))
      },reflect(g.last!.from),reflect(g.last!.to))!
      assert.equal(mirror.end,'checkmate')
      assert.deepEqual(findFinishes(mirror),result.mates)
    }
  }
})

test('语音关闭一般战术仍保留基础播报，组合播报不会重复将军',()=>{
  function cues(main:Cue, enabled=false){
    const sample=samples.find(x=>x.expected[0]===main)!
    const h=framesFor(sample)
    return voiceCue(analyse(h.at(-2)!,h.at(-1)!,h.length-1,h.at(-3)),enabled)
  }
  assert.equal(cues('pinRook',true),'pinRook')
  assert.equal(cues('pinRook'),'check')
  assert.equal(cues('advisor'),'advisor')
  assert.equal(cues('elephant'),'elephant')
  assert.equal(cues('rook'),'rook')
  assert.equal(cues('check'),'check')
  assert.equal(cues('again'),'again')
  assert.equal(cues('center'),undefined)
  assert.equal(cues('fork',true),'fork')
  assert.equal(cues('battery',true),'battery')
  assert.equal(cues('hook',true),'hook')
  assert.equal(cues('stable',true),'stable')
  assert.equal(cues('skewer',true),'skewer')
})

test('马将军、打死車和闪击按棋局识别，红黑镜像一致',()=>{
  for(const sample of samples.filter(s=>s.expected.some(id=>['hook','stable','trap','reveal','skewer','fork'].includes(id) || s.name.includes('让腿')))) {
    const h=framesFor(sample), prev=h.at(-2)!, last=h.at(-1)!.last!
    const mirrored={turn:opposite(prev.turn),pieces:prev.pieces.map(p=>({...p,side:opposite(p.side),at:89-p.at}))}
    const after=move(mirrored,89-last.from,89-last.to)!
    assert.deepEqual(analyse(mirrored,after,25).hits,sample.expected,sample.name)
  }
})
