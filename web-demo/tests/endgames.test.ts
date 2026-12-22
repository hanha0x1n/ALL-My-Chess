// 每次改题都用正式棋规复核，不依赖黑方恰好走入某条主线。
import test from 'node:test'
import assert from 'node:assert/strict'
import {levels,initial} from '../src/endgames.ts'
import {solver,plan} from '../src/endgameSolver.ts'
import {legalMoves,move,type Game} from '../src/game.ts'

test('关卡编号、局面唯一，两章各自按最短胜步排序',()=>{
  const all=Object.values(levels).flat()
  assert.ok(levels.chain.length===100&&levels.open.length===50)
  assert.equal(new Set(all.map(l=>l.id)).size,all.length)
  assert.equal(new Set(all.map(l=>l.fen)).size,all.length)
  const canonical=all.map(l=>{
    const pieces=initial(l).pieces
    return [true,false].map(flip=>pieces.map(p=>p.side+p.kind+(flip?p.at+8-2*(p.at%9):p.at)).sort().join()).sort()[0]
  })
  assert.equal(new Set(canonical).size,all.length,'题目不可左右镜像重复')
  assert.equal(new Set(all.map(l=>l.name)).size,all.length)
  for(const list of Object.values(levels))list.forEach((l,i)=>{
    assert.equal(l.limit,l.optimal*2)
    assert.ok(l.unlock>=5&&l.unlock<=20)
    assert.ok(!i||l.limit>=list[i-1]!.limit)
  })
})
for(const l of Object.values(levels).flat()){
  test(l.id+' '+l.name+' · 红先限步必胜',()=>{
    const start=initial(l),chain=l.track==='chain'
    const solve=solver(chain)
    assert.equal(start.turn,'red')
    assert.ok(!start.checked&&!start.end)
    if(chain){
      const black:Game={...start,turn:'black'}
      assert.ok(legalMoves(black).some(s=>move(black,s.from,s.to)?.end==='checkmate'))
    }else assert.equal(solver(true)(start,l.optimal).length,0)
    assert.equal(solve(start,l.optimal,true)[0]?.distance,l.optimal)
    function verify(g:Game,left:number){
      const choices=solve(g,left,true)
      assert.ok(choices.length>0)
      if(chain)assert.equal(choices.length,1)
      for(const {step} of choices){
        const b=move(g,step.from,step.to)!
        if(chain)assert.ok(b.checked)
        if(b.end){assert.equal(b.winner,'red');continue}
        assert.ok(left>1)
        for(const reply of legalMoves(b)){
          const r=move(b,reply.from,reply.to)!
          if(r.end)assert.equal(r.winner,'red')
          else verify(r,left-1)
        }
      }
    }
    verify(start,l.optimal)
  })
}
test('开放型允许不同首着，偏离胜法后不套用初始答案',()=>{
  assert.ok(solver(false)(initial(levels.open.find(l=>l.id==="open-05")!),3,true).length>1)
  const b=move(initial(levels.open[0]!),12,11)!
  const r=plan(b,1,false)!
  assert.equal(plan(move(b,r.from,r.to)!,1,false),undefined)
})

test('开放型可以多走两步，恰好在上限取胜仍有效',()=>{
  const l=levels.open.find(l=>l.id==='open-02')!
  assert.equal(l.optimal,2)
  assert.equal(l.limit,4)
  let g=move(initial(l),40,22)!
  for(const [left,from,to] of [[3,3,12],[3,77,76],[2,5,13],[2,22,13],[1,12,3],[1,13,9]] as const){
    assert.deepEqual(plan(g,left,false),{from,to})
    g=move(g,from,to)!
  }
  assert.equal(g.winner,'red')
})
