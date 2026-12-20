// 落点风险看对方当前能否合法占便宜，测试用截图局面与正反例区分有根和不亏。
import { test } from 'node:test'
import { strictEqual, ok } from 'node:assert'
import { moveHints, threats, variantHints } from '../src/boardView.ts'
import { move } from '../src/game.ts'
import { fromFen } from '../src/positionCode.ts'
import { advance, begin, blank } from '../src/variant.ts'
import { setup } from './positions.ts'

const board='rnbakab1r/3c5/9/P2N1np1p/7c1/1C4P2/2p4CP/9/4A4/R1B1KABNR b - - 0 1'

test('截图黑马跳边有車生根，但红兵吃马仍标红，跳中路标绿',()=>{
  const g=fromFen(board)
  const hints=moveHints(g,1)
  strictEqual(hints.get(18),'risky')
  strictEqual(hints.get(20),'safe')
  const next=move(g,1,18)!
  strictEqual(threats(next,'black').get(18),'danger')
  const capture=move(next,27,18)!
  ok(move(capture,0,18))
})

test('创造模式使用同一风险判断，红黑互换后卒吃有根傌仍标红',()=>{
  const g=begin({...blank(),flags:['advisor']},board)
  const hints=variantHints(g,'walk',1)
  strictEqual(hints.get(18),'risky')
  strictEqual(hints.get(20),'safe')
  const inverse=setup({16:81,17:82,11:54})
  strictEqual(moveHints(inverse,82).get(63),'risky')
  ok(move(move(move(inverse,82,63)!,54,63)!,81,63))
})

test('有根俥被马吃标红，被同级車吃可兑标绿，同时受攻按最亏的吃法标红',()=>{
  const pieces={16:36,24:56}
  strictEqual(moveHints(setup({...pieces,1:19}),36).get(38),'risky')
  strictEqual(moveHints(setup({...pieces,0:2}),36).get(38),'safe')
  const both=setup({...pieces,0:2,1:19})
  strictEqual(moveHints(both,36).get(38),'risky')
  strictEqual(threats(move(both,36,38)!,'red').get(38),'danger')
})

test('截图中 26 黑馬守住 7 黑車，88 红俥无根，亮灯按各自能否回吃独立计算',()=>{
  const fen='rn1a1kbr1/1R2a4/3c4n/p3C3p/2p3b2/5N3/P1P1P3P/4C4/9/2BAKABR1 w - - 0 1'
  const pos=fromFen(fen)
  const taken=move(pos,88,7)!
  ok(move(taken,26,7))
  for(const g of [pos,begin({...blank(),flags:['advisor']},fen)]){
    strictEqual(threats(g,'red').has(7),false)
    strictEqual(threats(g,'black').has(7),false)
    strictEqual(threats(g,'red').get(88),'danger')
    strictEqual(threats(g,'black').get(88),'opportunity')
  }
  const blocked=setup({0:7,1:26,11:17,24:88})
  strictEqual(threats(blocked,'red').get(7),'opportunity')
})

test('吃满十二子的同一手将死仍然触发绝杀，有合法应将则仅目标获胜',()=>{
  for(const [row,end] of [['3nkn3','checkmate'],['3nk4','goal']] as const){
    const g=begin({...blank(),goal:'twelve'},row+'/3Rc4/9/9/4R4/9/9/9/9/4K4 w - - 0 1')
    g.stats.red.score=11
    const next=advance(g,{op:'walk',from:40,to:13})!
    strictEqual(next.checked,true)
    strictEqual(next.winner,'red')
    strictEqual(next.end,end)
  }
})
