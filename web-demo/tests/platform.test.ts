// 平台回归通过真实 SQLite 与正式房间裁判，无需联网或注册外部账号。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {initialRank} from '../src/ranking.ts'
import {platform} from '../server/platform.ts'
import {Room} from '../server/match.ts'
import {presets} from '../src/localMatch.ts'
import {type Hub,type Archive,type SyncItem} from '../src/platformTypes.ts'
import {blank} from '../src/variant.ts'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const password='test-only-phrase'
async function pair(){
 const rooms=new Map<string,Room>()
 const hub=platform(rooms)
 const make=(login:string)=>hub.call({op:'register',confirmation:password,login,password}) as Promise<Hub>
 const [a,b]=await Promise.all([make('alpha'),make('bravo')])
 const send=(who:Hub,op:string,body={})=>hub.call({op,token:who.token,...body}) as Promise<Hub>
 const library=(who:Hub)=>hub.call({op:'library',token:who.token}) as Promise<{games:Archive[];items:SyncItem[]}>
 return {rooms,hub,a,b,send,library}
}
test('注册查重、多端会话、单独注销，跨账号不可见，重启服务后记录存在',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'chess-club-'))
 const path=join(dir,'test.sqlite')
 let hub=platform(new Map(),path)
 t.after(()=>{hub.close();rmSync(dir,{recursive:true,force:true})})
 const a=await hub.call({op:'register',confirmation:password,login:'alpha',password}) as Hub
 await assert.rejects(hub.call({op:'register',confirmation:password,login:'Alpha',password}))
 await assert.rejects(hub.call({op:'login',login:'alpha',password:'no-access'}))
 const b=await hub.call({op:'login',login:'alpha',password}) as Hub
 await hub.call({op:'profile',token:b.token,name:'新昵称'})
 await hub.call({op:'logout',token:a.token})
 await assert.rejects(hub.call({op:'state',token:a.token}))
 hub.close();hub=platform(new Map(),path)
 assert.equal((await hub.call({op:'state',token:b.token}) as Hub).profile.name,'新昵称')
})
test('申请、确认、撤回邀请、入座、好友房自由改时限、创造局结算不计分',async t=>{
 const {a,b,send,hub,rooms,library}=await pair();t.after(hub.close)
 await assert.rejects(send(a,'invite',{login:'bravo'}))
 await send(a,'add',{login:'bravo'})
 assert.equal((await send(b,'state')).friends[0]!.status,'received')
 await send(b,'accept',{login:'alpha'})
 const invite=async()=>(await send(a,'invite',{login:'bravo'})).requests[0]!.id
 const id=await invite()
 await send(a,'answer',{id,agree:false})
 await assert.rejects(send(b,'answer',{id,agree:true}))
 const accepted=await send(b,'answer',{id:await invite(),agree:true})
 const other=await send(a,'state')
 assert.equal(accepted.ticket!.code,other.ticket!.code)
 assert.notEqual(accepted.ticket!.token,other.ticket!.token)
 const r=rooms.get(accepted.ticket!.code)!,now=Date.now()
 r.act(r.host,'setup',r.rev,{type:'configure',preset:2,opening:[],setup:{...blank(),veil:'camp'}},now)
 for(const p of Object.values(r.players))r.act(p,'ready',r.rev,{type:'ready'},now)
 assert.equal(r.clock.preset,2)
 r.act(r.host,'giveup',r.rev,{type:'resign'},now+5)
 assert.equal((await library(a)).games[0]!.record.setup?.veil,'camp')
 assert.equal((await send(b,'state')).profile.ladder.rounds,0)
 await send(a,'remove',{login:'bravo'})
 assert.equal((await send(b,'state')).friends.length,0)
})
test('取消匹配即离队，排位只开慢棋，重复结算只计一次，棋谱与排行一致',async t=>{
 const {a,b,send,hub,rooms,library}=await pair();t.after(hub.close)
 await send(a,'queue');await send(a,'cancel')
 assert.ok((await send(b,'queue')).queued);assert.equal(rooms.size,0)
 const state=await send(a,'queue',{preset:2})
 const r=rooms.get(state.ticket!.code)!
 const now=Date.now()
 assert.ok(r.ranked);assert.equal(r.phase,'playing')
 assert.deepEqual(presets[r.clock.preset],{name:'慢棋',minutes:15,seconds:90,opening:30,sandbox:true})
 assert.throws(()=>r.act(r.host,'q',r.rev,{type:'configure',preset:1,opening:[]},now))
 assert.throws(()=>r.act(r.host,'pause',r.rev,{type:'ask',kind:'pause'},now))
 r.act(r.players.red!,'go',r.rev,{type:'move',from:54,to:45},now+100)
 r.act(r.players.black!,'end',r.rev,{type:'resign'},now+200)
 r.onResult!(now+250)
 assert.equal((await library(a)).games.length,1)
 assert.equal((await library(b)).games[0]!.record.steps!.length,1)
 assert.deepEqual((await send(b,'state')).board.map(p=>[p.ladder.stars,p.wins,p.losses]),[[3,1,0],[0,0,1]])
 assert.throws(()=>r.act(r.host,'again',r.rev,{type:'rematch'},now+300))
})
test('排位超时与和棋通过同一结算入口，普通和棋星数不变',async t=>{
 const {a,b,send,hub,rooms}=await pair();t.after(hub.close)
 await send(a,'queue');await send(b,'queue')
 const r=[...rooms.values()][0]!,now=Date.now()
 r.act(r.host,'draw',r.rev,{type:'ask',kind:'draw'},now)
 r.act(r.players.black!,'agree',r.rev,{type:'answer',agree:true},now+1)
 assert.deepEqual((await send(b,'state')).board.map(p=>[p.ladder.stars,p.draws]),[[0,1],[0,1]])
 await send(a,'queue');await send(b,'queue')
 const next=[...rooms.values()][1]!
 next.tick(Date.now()+31000)
 assert.equal((await send(a,'state')).board[0]!.ladder.stars,3)
})
test('各类同步项按账号隔离，离线重发幂等，冲突保留原值，新版本显式解决',async t=>{
 const {a,b,hub,library}=await pair();t.after(hub.close)
 const put=(item:SyncItem)=>hub.call({op:'put',token:a.token,item})
 for(const [key,value] of Object.entries({position:'fen',variantPosition:'fen2',prefs:{jade:true},creation:{rules:blank()},'star.1':true,'record.1':{id:1},'note.1':'甲'})){
   assert.deepEqual(await put({key,value,rev:0}),{rev:1})
   assert.deepEqual(await put({key,value,rev:0}),{rev:1})
 }
 assert.equal((await library(b)).items.length,0)
 assert.deepEqual(await put({key:'note.1',rev:0,value:'乙'}),{conflict:{key:'note.1',rev:1,value:'甲'}})
 assert.deepEqual(await put({key:'note.1',rev:1,value:'乙'}),{rev:2})
 await assert.rejects(put({key:'points',rev:0,value:5000}))
 assert.equal((await library(a)).items.length,7)
})

// 使用临时库模拟老账号升级和跨进程重启，不需要在正式服务添加调段接口。
test('旧积分不影响星级，排队按各自等待时间自动扩围，晋级首胜重启后保留',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'chess-rank-'))
 const file=join(dir,'ladder.sqlite')
 const rooms=new Map<string,Room>()
 let hub=platform(rooms,file)
 t.after(()=>{hub.close();rmSync(dir,{recursive:true,force:true})})
 const now=Date.now()
 const make=(login:string)=>hub.call({op:'register',confirmation:password,login,password},now) as Promise<Hub>
 const [a,b]=await Promise.all([make('one'),make('two')])
 hub.close()
 const db=new DatabaseSync(file)
 db.prepare('UPDATE users SET points=9999 WHERE id=?').run(b.profile.id)
 db.prepare('INSERT INTO ladder VALUES(?,?)').run(a.profile.id,JSON.stringify({...initialRank(),tier:6,stars:50}))
 db.close()
 hub=platform(rooms,file)
 const call=(who:Hub,op:string,ms:number)=>hub.call({op,token:who.token},now+ms) as Promise<Hub>
 await call(a,'queue',0)
 assert.equal((await call(b,'queue',2000)).profile.ladder.stars,0)
 for(let ms=10000;ms<=60000;ms+=10000){
   assert.equal((await call(a,'state',ms)).queueMs,ms)
   assert.ok((await call(b,'state',ms)).queued)
 }
 assert.ok((await call(a,'state',61999)).queued)
 const last=await call(b,'state',62000)
 assert.ok(!last.queued&&last.ticket)
 const room=rooms.get(last.ticket.code)!
 const loser=Object.values(room.players).find(p=>p.uid===b.profile.id)!
 room.act(loser,'giveup',room.rev,{type:'resign'},now+62100)
 const winner=Object.values(room.players).find(p=>p.uid===a.profile.id)!
 assert.deepEqual(room.view(winner,now+62200).settlement?.details,['晋级首胜，还需一胜'])
 assert.equal(room.view(loser,now+62200).settlement?.outcome,'负')
 const check=await call(a,'state',62300)
 assert.equal(check.board[0]!.id,a.profile.id)
 assert.equal(check.profile.ladder.qualifier,1)
 assert.equal('last' in check.board[0]!.ladder,false)
 hub.close();rooms.clear()
 hub=platform(rooms,file)
 assert.deepEqual((await call(a,'state',62400)).profile,check.profile)
})
