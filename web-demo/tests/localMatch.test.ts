// 用固定时间戳验证同机双钟、悔棋与重入。测试无需等待手机真实超时。
import test from 'node:test'
import assert from 'node:assert/strict'
import { clocks, completeTurn, formatTime, mustReturn, newClock, pause, readSettings,
  restore, resume, settings, snapshot, takeBack } from '../src/localMatch.ts'
import { choose, createSession, current, sandbox, undo } from '../src/session.ts'

test('慢快棋首手 30 秒，闪电棋首手 15 秒，之后双方分别按 90、40、20 秒',()=>{
  for(const [i,bank,limit] of [[0,900000,90000],[1,600000,40000],[2,300000,20000]] as const) {
    const c=newClock(i,true,100)
    const t=clocks(c,'red',101)
    assert.equal(t.red,bank-1)
    assert.equal(t.black,bank)
    const first=i===2?15000:30000
    assert.equal(t.step,first-1)
    assert.equal(formatTime(t.step),i===2?'00:15':'00:30')
    assert.equal(clocks(c,'red',99).red,bank)
    assert.equal(clocks(c,'red',first+100).expired,'step-time')
    completeTurn(c,first-900)
    assert.equal(clocks(c,'black',first-900).step,limit)
    assert.equal(clocks(c,'black',first-900+limit).expired,'step-time')
    completeTurn(c,first+100)
    assert.equal(clocks(c,'red',first+100).step,limit)
  }
})
test('悔棋退回首手，已消耗的首手思考时间不退还',()=>{
  const c=newClock(2,false,0)
  completeTurn(c,4000)
  assert.deepEqual(clocks(c,'black',6500),{red:296000,black:297500,step:17500,remaining:17500,expired:undefined})
  takeBack(c,6500)
  assert.equal(clocks(c,'red',7500).step,10000)
  assert.equal(clocks(c,'red',17500).expired,'step-time')
})
test('闪电棋新局首手 15 秒截止，上一版存档保留 30 秒',()=>{
  const c=newClock(2,false,0), session=createSession()
  choose(session,64); choose(session,67); completeTurn(c,14000)
  const raw=snapshot(session,c,false)
  assert.equal(clocks(restore(raw).clock,'black',15000).step,19000)
  const invalid=JSON.parse(raw)
  const old=restore(JSON.stringify({...invalid,version:2,clock:{...c,spent:[29000],since:29000}}))
  assert.equal(JSON.parse(snapshot(old.session,old.clock,false)).version,2)
  takeBack(old.clock,30000)
  assert.equal(clocks(old.clock,'red',30000).step,1000)
  invalid.clock.spent[0]=15000
  assert.throws(()=>restore(JSON.stringify(invalid)))
})
test('旧版慢棋存档的历史首手超过 30 秒仍可续下',()=>{
  const old=restore(JSON.stringify({version:1,clock:{...newClock(0,false,50000),spent:[49000]},steps:[{from:64,to:67}],flipped:false}))
  assert.equal(clocks(old.clock,'black',50000).step,60000)
  assert.equal(JSON.parse(snapshot(old.session,old.clock,false)).version,1)
})
test('后台一次跨过步时和局时，按最早截止时间结算',()=>{
  const c=newClock(2,false,0)
  for(let i=1;i<=30;i++) completeTurn(c,i*19000-5000)
  assert.equal(clocks(c,'red',584999).remaining,1)
  assert.equal(clocks(c,'red',585000).expired,'game-time')
  assert.equal(clocks(c,'red',900000).expired,'game-time')
})
test('暂停重复触发不扣时，继续后从剩余时间起算',()=>{
  const c=newClock(1,false,100)
  pause(c,1100); pause(c,9000)
  assert.equal(clocks(c,'red',200000).step,29000)
  resume(c,200000); resume(c,201000)
  assert.equal(clocks(c,'red',203000).step,26000)
})
test('沙盘在下方剩十秒时返回，另一侧仅超时才强退',()=>{
  assert(!mustReturn('red','red',10001))
  assert(mustReturn('black','black',10000))
  assert(!mustReturn('red','black',1))
  assert(mustReturn('red','black',0))
})
test('保存吃子后重建棋谱、身份、时间、朝向和悔棋历史',()=>{
  const session=createSession(),c=newClock(0,true,0)
  for (const n of [64,67,25,88]) choose(session,n)
  completeTurn(c,345); completeTurn(c,1298); pause(c,3000)
  const raw=snapshot(session,c,true)
  const copy=restore(raw)
  assert.deepEqual(copy.session,session)
  assert.deepEqual(copy.clock,c)
  assert(copy.flipped)
  assert(undo(copy.session))
  assert.equal(current(copy.session).pieces.length,32)
  assert.equal(current(session).pieces.length,31)
  assert.throws(()=>snapshot(sandbox(current(session)),c,false))
  assert.throws(()=>snapshot(copy.session,c,false))
})
test('拒绝非法棋谱、缺失时间、负数、越界参数和已超时的历史着法',()=>{
  const data={version:3,flipped:false,clock:{...newClock(2,false,10),spent:[123]},steps:[{from:64,to:67}]}
  assert.equal(restore(JSON.stringify(data)).session.history.length,2)
  for (const change of [{version:4},{flipped:2},{steps:[{from:64,to:47}]},{steps:[{from:64,to:90}]},
    ...[{spent:[]},{spent:[-1]},{spent:[15000]},{preset:4},{since:-2},{elapsed:'1'}].map(o=>({clock:{...data.clock,...o}}))])
    assert.throws(()=>restore(JSON.stringify({...data,...change})))
  assert.throws(()=>restore('{'))
})
test('设置逐项校验，关闭提示不会修改默认配置',()=>{
  assert.deepEqual(readSettings('{'),settings)
  assert.deepEqual(readSettings('{"legal":false,"lights":1}'),{...settings,legal:false})
  assert.equal(settings.legal,true)
})
