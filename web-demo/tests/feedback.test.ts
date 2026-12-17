// 优先级、开关、镜像与所有人工标注逐局核对。识别过程不得写回棋局。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyse, findFinishes, playlist, type Cue } from '../src/tactics.ts'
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
  function cues(main:Cue, enabled=false, defend=false){
    const sample=samples.find(x=>x.expected[0]===main)!
    const h=framesFor(sample)
    return playlist(analyse(h.at(-2)!,h.at(-1)!,h.length-1,h.at(-3)),enabled,defend)
  }
  assert.deepEqual(cues('pinRook',true),['pinRook','take'])
  assert.deepEqual(cues('pinRook'),['check','take'])
  assert.deepEqual(cues('advisor'),['take'])
  assert.deepEqual(cues('rook'),['rook'])
  assert.deepEqual(cues('check',false,true),['defend'])
  assert.deepEqual(cues('again'),['again'])
  assert.deepEqual(cues('center'),[])
  assert.deepEqual(cues('fork',true),['fork'])
  assert.deepEqual(cues('battery',true),['check','battery'])
})
