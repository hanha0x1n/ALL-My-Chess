// 验证 FEN / UCI 互转、自定义开局边界、黑先时钟、续局与房间同步。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {fromFen,fromUci,toFen,toUci} from '../src/positionCode.ts'
import {legalMoves,move,start} from '../src/game.ts'
import {clocks,completeTurn,newClock,restore,snapshot} from '../src/localMatch.ts'
import {Room} from '../server/match.ts'
import {current} from '../src/session.ts'

const origin='rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'
const black=origin.replace(' w ',' b ')
test('全部交叉点 UCI 互转和当头炮坐标',()=>{
  assert.deepEqual(fromUci('b2e2'),{from:64,to:67})
  assert.deepEqual(fromUci('a9i0'),{from:0,to:89})
  for(let i=0;i<90;i++)assert.deepEqual(fromUci(toUci(i)+toUci(89-i)),{from:i,to:89-i})
  for(const text of ['(none)','0000','a0j1','a9a8 quit'])assert.throws(()=>fromUci(text))
})
test('标准开局、黑先、自定义局面标准化和 60 手往返',()=>{
  assert.equal(toFen(start()),origin)
  assert.equal(toFen(fromFen(black)),black)
  let g=start()
  for(let i=0;i<60;i++){
    const live=legalMoves(g)
    const encoded=toFen(g)
    const copy=fromFen(encoded)
    assert.equal(toFen(copy),encoded)
    assert.deepEqual(legalMoves(copy).map(s=>toUci(s.from)+toUci(s.to)).sort(),live.map(s=>toUci(s.from)+toUci(s.to)).sort())
    const step=live[(i*53+7)%live.length]!
    const next=move(g,step.from,step.to)!
    g=next.end?start():next
  }
})
test('拒绝缺将、照面、非法兵位、超量棋子及已将死局面',()=>{
  for(const invalid of [origin.replace('k','1'),origin.replace('1P1P','1PP1'),origin.replace('rnb','rrr'),
    '4k4/9/9/9/9/9/9/9/9/4K4 w','4k4/9/9/9/9/9/9/9/4R4/4K4 w',
    origin.replace('rnb','rbn'),origin+' quit', 'rnbakabnr/9/1c5c1/4C1p2/p1p5p/4C4/P1P1P1P1P/9/9/RNBAKABNR b - - 0 1']){
    assert.throws(()=>fromFen(invalid),invalid)
  }
})
test('黑先自定义人机续局保留先手、棋力和双方用时',()=>{
  const first=fromFen(black)
  const second=move(first,1,20)!
  const clock={...newClock(0,false,0),difficulty:2,fen:black}
  completeTurn(clock,1300)
  const saved=snapshot({history:[first,second],selected:null,needsSelection:false},clock,false)
  const restored=restore(saved)
  assert.equal(restored.clock.difficulty,2)
  assert.equal(toFen(current(restored.session)),toFen(second))
  assert.equal(clocks(restored.clock,'red',1500).black,900000-1300)
  assert.equal(clocks(restored.clock,'red',1500).red,900000-200)
})
test('好友房双方同步自定义黑先，非法改局不生效，换边保留初始盘面',()=>{
  const r=new Room('0123',0)
  const a=r.host,b=r.join('0123',0)
  r.act(a,'config',r.rev,{type:'configure',preset:0,opening:[],fen:black},1)
  assert.throws(()=>r.act(a,'broken',r.rev,{type:'configure',preset:1,opening:[],fen:'bad'},2))
  assert.equal(r.view(b,2).fen,black)
  for(const p of [a,b])r.act(p,'go',r.rev,{type:'ready'},3)
  r.act(b,'move',r.rev,{type:'move',from:1,to:20},2003)
  assert.equal(r.view(a,2003).game.turn,'red')
  assert.equal(clocks(r.clock,'red',2003).black,898000)
  r.act(a,'end',r.rev,{type:'resign'},2004)
  for(const p of [a,b])r.act(p,'again',r.rev,{type:'rematch'},2100)
  assert.equal(toFen(r.view(a,2100).game),black)
  assert.equal(r.view(a,2100).side,'black')
})
