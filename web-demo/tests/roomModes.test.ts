// 覆盖同一个房号里的玩法切换、准备失效和多人视角。用服务器公开的棋谱重建两端局面。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Room} from '../server/match.ts'
import {blank,variantReplay,type Setup} from '../src/variant.ts'
import {roomMode,type Action,type RoomOptions} from '../src/roomProtocol.ts'
import {toFen} from '../src/positionCode.ts'
import {start} from '../src/game.ts'

const black=toFen({...start(),turn:'black'})
function table(){
  const r=new Room('0010',0),a=r.host,b=r.join('0010',1)
  let serial=0
  const act=(p:typeof a,action:Action,rev=r.rev)=>r.act(p,String(++serial),rev,action,serial+5)
  const set=(options:RoomOptions)=>act(a,{type:'configure',opening:[],...options})
  const ready=()=>{act(a,{type:'ready'});act(b,{type:'ready'})}
  return {r,a,b,act,set,ready}
}
const mixed:Setup={...blank(),veil:'mixed'}
test('同桌换玩法使准备失效，过期准备不能跨配置，错误配置不会覆盖原棋局',()=>{
  const {r,a,b,act,set}=table()
  act(b,{type:'ready'})
  const old=r.rev
  set({preset:2,setup:mixed})
  assert.equal(roomMode(r.view(b,20)),'纯揭棋')
  assert.deepEqual(r.view(a,20).ready,[])
  assert.throws(()=>act(b,{type:'ready'},old),/更新/)
  act(b,{type:'ready'})
  const before=r.view(a,30)
  assert.throws(()=>set({preset:0,setup:mixed,fen:black}))
  assert.throws(()=>act(b,{type:'configure',preset:0,opening:[]}))
  assert.deepEqual(r.view(a,30),before)
  set({preset:1,fen:black})
  assert.equal(r.view(a,30).game.turn,'black')
  assert.equal(roomMode(r.view(b,30)),'自定义棋局')
  assert.equal(r.view(a,30).setup,undefined)
  act(a,{type:'configure',opening:[{from:64,to:67},{from:1,to:20}],preset:0})
  assert.equal(roomMode(r.view(a,30)),'普通象棋')
  assert.equal(r.view(b,30).fen,undefined)
  assert.equal(r.view(b,30).opening.length,2)
})
test('旧版入座后不能被切换到看不懂的规则，换上兼容来客可继续设置',()=>{
  const r=new Room('0010',0),a=r.host,b=r.join('0010',1,false)
  const options:Action={type:'configure',preset:1,setup:mixed,opening:[]}
  assert.throws(()=>r.act(a,'set',r.rev,options,2),/版本/)
  r.act(b,'leave',r.rev,{type:'leave'},3)
  r.act(a,'set',r.rev,options,4)
  assert.throws(()=>r.join('0010',5,false),/客户端/)
  assert.equal(r.view(r.join('0010',6),7).setup?.veil,'mixed')
})
for(const veil of ['camp','mixed'] as const)test(veil+' 两端仅收到已揭身份，改走同一暗子身份不变',()=>{
  const {r,a,b,act,set,ready}=table()
  set({setup:{...blank(),veil},preset:0});ready()
  const before=r.view(b,20)
  assert.equal(before.game.pieces.filter(p=>p.covered).length,30)
  assert.deepEqual(before.plays,[])
  assert.doesNotMatch(JSON.stringify(before),/"(deal|pool|draw|taken|base)":/)
  const play={op:'walk',from:81,to:72} as const
  assert.throws(()=>act(a,{type:'variant',play:{...play,draw:5}}))
  act(a,{type:'variant',play})
  const first=r.view(a,40)
  assert.equal(typeof first.plays![0]!.draw,'number')
  act(a,{type:'ask',kind:'undo'});act(b,{type:'answer',agree:true})
  assert.deepEqual(r.view(b,45).plays,[])
  act(a,{type:'variant',play:{...play,to:63}})
  const last=r.view(b,50)
  assert.equal(last.plays![0]!.draw,first.plays![0]!.draw)
  assert.deepEqual(last.game,r.view(a,50).game)
  assert.deepEqual(variantReplay(last.setup!,undefined,last.plays!,null).at(-1)!.pieces,last.game.pieces)
})
test('黑先、阵前合成和技能在同一房间叠加，换边再战还原开局',()=>{
  const {r,a,b,act,set,ready}=table()
  set({preset:1,fen:black,setup:{...blank(),flags:['rh','freeze','pawn'],pairs:[{from:81,to:82}],goal:'twelve'}})
  ready()
  const before=r.view(a,30)
  assert.equal(before.game.pieces.length,31)
  assert.equal(roomMode(before),'自定义棋局 · 创造模式')
  assert.throws(()=>set({preset:0}),/开局前/)
  act(b,{type:'variant',play:{op:'walk',from:27,to:36}})
  act(b,{type:'skill',choice:{op:'freeze',from:82,to:82}})
  act(a,{type:'variant',play:{op:'walk',from:54,to:55}})
  const v=r.view(b,50)
  assert.deepEqual(variantReplay(v.setup!,v.fen,v.plays!,null).at(-1)!.pieces,v.game.pieces)
  act(a,{type:'resign'})
  act(a,{type:'rematch'});act(b,{type:'rematch'})
  const next=r.view(a,60)
  assert.equal(next.side,'black')
  assert.equal(next.clock.preset,1)
  assert.deepEqual(next.game,before.game)
  assert.deepEqual(next.plays,[])
})

// 模拟安卓 WebView 已刷新、转发服务仍保留之前长轮询的情形。
test('同一席位重连立即释放旧轮询，下一次监听正常收到消息',async()=>{
  const {createServer}=await import('node:http')
  const {once}=await import('node:events')
  const {createRoom}=await import('../server/room.ts')
  const service=createRoom()
  const server=createServer((req,res)=>service.handle(req,res,()=>res.end()))
  server.listen(0,'127.0.0.1')
  try{
    await once(server,'listening')
    const address=server.address()
    assert.ok(address&&typeof address==='object')
    const url='http://127.0.0.1:'+address.port+'/api/room/'
    const request=(path:string,body:object)=>fetch(url+path,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(3500)
    })
    const {ticket,view}=await (await request('create',{password:'0044',preset:1,fen:black})).json()
    assert.equal(view.game.turn,'black')
    assert.equal(view.clock.preset,1)
    const listen=async()=>{
      const started=once(server,'request')
      const response=request('watch',{...ticket,seq:view.seq})
      const [req]=await started
      if(!req.readableEnded)await once(req,'end')
      await new Promise<void>(resolve=>setImmediate(resolve))
      return {response}
    }
    const old=await listen()
    const snapshot=await request('watch',ticket)
    assert.equal(snapshot.status,200)
    assert.equal((await old.response).status,200)
    const next=await listen()
    await request('act',{...ticket,id:'chat1',rev:view.rev,action:{type:'chat',text:'好棋'}})
    const reply=await next.response
    assert.equal(reply.status,200)
    assert.equal((await reply.json()).view.messages.at(-1).text,'好棋')
  }finally{server.close();server.closeAllConnections();service.close()}
})
