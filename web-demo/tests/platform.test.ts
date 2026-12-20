// 平台回归通过真实 SQLite 与正式房间裁判，无需联网或注册外部账号。
import {test} from 'node:test'
import assert from 'node:assert/strict'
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
 const make=(login:string)=>hub.call({op:'register',login,password}) as Promise<Hub>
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
 const a=await hub.call({op:'register',login:'alpha',password}) as Hub
 await assert.rejects(hub.call({op:'register',login:'Alpha',password}))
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
 assert.equal((await send(b,'state')).profile.points,1000)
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
 assert.deepEqual((await send(b,'state')).board.map(p=>[p.points,p.wins,p.losses]),[[1016,1,0],[984,0,1]])
 assert.throws(()=>r.act(r.host,'again',r.rev,{type:'rematch'},now+300))
})
test('排位超时与和棋通过同一结算入口，和棋分数不变',async t=>{
 const {a,b,send,hub,rooms}=await pair();t.after(hub.close)
 await send(a,'queue');await send(b,'queue')
 const r=[...rooms.values()][0]!,now=Date.now()
 r.act(r.host,'draw',r.rev,{type:'ask',kind:'draw'},now)
 r.act(r.players.black!,'agree',r.rev,{type:'answer',agree:true},now+1)
 assert.deepEqual((await send(b,'state')).board.map(p=>[p.points,p.draws]),[[1000,1],[1000,1]])
 await send(a,'queue');await send(b,'queue')
 const next=[...rooms.values()][1]!
 next.tick(Date.now()+31000)
 assert.equal((await send(a,'state')).board[0]!.points,1016)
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
