// 使用可控时间检查服务器裁决，网络延迟不参与这些断言。浏览器收发另由 roomFlow.cjs 验证。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Room, roomNumber } from '../server/match.ts'
import { current } from '../src/session.ts'
import { clocks } from '../src/localMatch.ts'
import type { Action } from '../src/roomProtocol.ts'
function table(){
  const room=new Room('0123',0)
  const a=room.host, b=room.join('0123',0)
  let serial=0
  const send=(by:typeof a,action:Action,now=100)=>room.act(by,String(++serial),room.rev,action,now)
  const start=()=>{send(a,{type:'ready'});send(b,{type:'ready'})}
  return {room,a,b,send,start}
}
const cannon={type:'move',from:64,to:67} as const
const horse={type:'move',from:1,to:20} as const
test('房间号和必填密码为四位数字，密码保留前导零',()=>{
  for (const bad of ['','123','12345','abcd','12 3','１２３４']) assert.throws(()=>new Room(bad,0),/密码/)
  const room=new Room('0123',0)
  assert.throws(()=>room.join('123',1),/密码/)
  room.join('0123',1)
  const rooms=new Map<string,Room>()
  for(let i=0;i<100;i++){
    const code=roomNumber(rooms)
    assert.match(code,/^[1-9][0-9]{3}$/)
    assert.ok(!rooms.has(code))
    rooms.set(code,room)
  }
})
test('房间口令、容量、房主权限和隔离',()=>{
  assert.throws(()=>new Room('0123',0).join('0124',1),/密码/)
  const {room,b,send}=table()
  assert.throws(()=>room.join('0123',2),/已满/)
  assert.throws(()=>send(b,{type:'configure',preset:2,opening:[]}),/房主/)
  send(b,{type:'chat',text:'好棋'})
  assert.equal(table().room.messages.length,0)
  assert.ok(!JSON.stringify(room.view(b,100)).includes(room.host.token))
})
test('设置时逐手检查指定开局并取消准备',()=>{
  const {room,a,b,send}=table()
  send(b,{type:'ready'})
  assert.throws(()=>send(a,{type:'configure',preset:2,opening:[horse,cannon]}))
  send(a,{type:'configure',preset:2,opening:[cannon,horse]})
  assert.equal(b.ready,false)
  assert.equal(current(room.match).pieces.find(p=>p.at===20)?.side,'black')
  assert.equal(room.clock.spent.length,0)
})
test('错方、非法坐标、重复编号、旧版本都不会多走一手',()=>{
  const {room,a,b,start,send}=table()
  start()
  assert.throws(()=>send(b,horse),/轮/)
  assert.throws(()=>send(a,{...cannon,to:43}),/不合法/)
  const rev=room.rev
  room.act(a,'same',rev,cannon,300)
  room.act(a,'same',rev,cannon,400)
  assert.throws(()=>room.act(b,'late',rev,horse,500),/更新/)
  assert.deepEqual(room.clock.spent,[200])
  assert.equal(current(room.match).turn,'black')
})
test('拒绝悔棋保持局面，接受后回到申请者上次走棋之前',()=>{
  const {room,a,b,start,send}=table()
  start()
  send(a,cannon,1100)
  send(a,{type:'ask',kind:'undo'},1200)
  assert.throws(()=>send(a,{type:'answer',agree:true},1300))
  send(b,{type:'answer',agree:false},1500)
  assert.equal(room.match.history.length,2)
  send(b,horse,1800)
  send(a,{type:'ask',kind:'undo'},1900)
  send(b,{type:'answer',agree:true},2000)
  assert.equal(room.match.history.length,1)
  assert.equal(room.clock.elapsed,1000)
})
test('共同暂停停止扣时，恢复后仍按原步时判负',()=>{
  const {room,a,b,start,send}=table()
  start()
  send(a,{type:'ask',kind:'pause'},200)
  send(b,{type:'answer',agree:true},1100)
  room.tick(60000)
  assert.equal(clocks(room.clock,'red',60000).step,29000)
  send(b,{type:'resume'},61000)
  room.tick(90000)
  assert.equal(current(room.match).end,'step-time')
})
test('断线与重连保持原席位，超时拒绝补走，终局锁定',()=>{
  const {room,a,b,start,send}=table()
  start()
  room.tick(16100)
  assert.equal(room.view(b,16100).opponent,'offline')
  room.touch(a,17000)
  assert.equal(room.view(a,17000).side,'red')
  assert.throws(()=>send(a,cannon,30100))
  assert.equal(current(room.match).winner,'black')
  assert.throws(()=>send(b,{type:'ask',kind:'undo'},31000))
})
test('和棋后双方同意换边，原房主仍可解散',()=>{
  const {room,a,b,start,send}=table()
  start()
  send(b,{type:'ask',kind:'draw'})
  send(a,{type:'answer',agree:true})
  assert.equal(current(room.match).end,'agreement')
  send(a,{type:'rematch'})
  send(b,{type:'rematch'})
  assert.equal(room.side(b),'red')
  assert.equal(room.round,2)
  send(b,{type:'resign'})
  send(a,{type:'leave'})
  assert.throws(()=>room.view(b,120),/解散/)
})
test('重炮七手由服务端判胜，好友退出后恢复空桌',()=>{
  const {room,a,b,start,send}=table()
  start()
  ;[[64,67],[27,36],[67,31],[35,44],[70,52],[29,38],[52,49]].forEach(([from,to],i)=>
    send(i%2?b:a,{type:'move',from:from!,to:to!}))
  assert.equal(current(room.match).end,'checkmate')
  send(b,{type:'leave'})
  assert.equal(room.phase,'waiting')
  assert.equal(room.match.history.length,1)
  assert.throws(()=>room.view(b,200))
})

test('同一版本同时准备，聊天不影响落子，重复发信只收一次',()=>{
  const {room,a,b}=table()
  const rev=room.rev
  room.act(a,'r',rev,{type:'ready'},100)
  room.act(b,'b',rev,{type:'ready'},101)
  assert.equal(room.phase,'playing')
  const startRev=room.rev
  for(let i=0;i<2;i++) room.act(b,'say',startRev,{type:'chat',text:'好棋'},102)
  room.act(a,'play',startRev,cannon,103)
  assert.equal(room.messages.length,1)
  assert.equal(room.match.history.length,2)
})
test('两桌同时对局，一桌落子不改变另一桌的版本与棋谱',()=>{
  const x=table(), y=table()
  x.start();y.start()
  const rev=y.room.rev
  x.send(x.a,cannon)
  assert.equal(y.room.rev,rev)
  assert.equal(y.room.match.history.length,1)
  assert.throws(()=>y.send(x.b,horse),/失效/)
})
test('闪电棋断线超过首手十五秒再连时已判负',()=>{
  const {room,a,send,start}=table()
  send(a,{type:'configure',preset:2,opening:[]})
  start()
  room.tick(15100)
  room.touch(a,20000)
  const view=room.view(a,20000)
  assert.equal(view.phase,'ended')
  assert.equal(view.game.end,'step-time')
  assert.equal(view.game.winner,'black')
})
