// 临时库同时打开玩家端和本机管理端，验证权限隔离、持久化、会话回收与审计。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {platform} from '../server/platform.ts'
import {adminServer} from '../server/admin.ts'
import type {Hub} from '../src/platformTypes.ts'
test('注册确认、管理口令、封禁、下线、重置、段位纠错与审计',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'chess-admin-')),file=join(dir,'test.sqlite')
  const hub=platform(new Map(),file)
  const server=adminServer(file,'only-for-testing')
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{
    hub.close()
    server.close()
    await once(server,'close')
    rmSync(dir,{recursive:true,force:true})
  })
  const addr=server.address()
  assert.ok(addr&&typeof addr!=='string')
  const origin='http://127.0.0.1:'+addr.port
  const send=async(data:object,token='only-for-testing',site=origin)=>fetch(origin+'/manage',{method:'POST',
    headers:{Origin:site,'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(data)})
  const password='temporary-test-password'
  const reg={op:'register',login:'player',password}
  await assert.rejects(hub.call(reg),/不一致/)
  await assert.rejects(hub.call({...reg,confirmation:'different'}),/不一致/)
  const a=await hub.call({...reg,confirmation:password}) as Hub
  const id=a.profile.id
  const call=async(op:string,fields:object={})=>{
    const res=await send({op,id,reason:'测试操作',...fields})
    const body=await res.json()
    assert.equal(res.status,200,body.error)
    return body
  }
  assert.equal((await send({op:'list'},a.token)).status,401)
  assert.equal((await send({op:'list'},undefined,'https://localhost')).status,403)
  assert.equal((await send({op:'ban',id})).status,400)
  await call('name',{name:'弈友'})
  const correction={tier:4,stars:23,previousTier:0,previousStars:0}
  await call('rank',correction)
  assert.equal((await send({op:'rank',id,reason:'重复提交',...correction})).status,400)
  const list=await call('list',{search:'弈友'})
  assert.equal(list.users[0].rank,'翡翠Ⅰ 5 星')
  assert.doesNotMatch(JSON.stringify(list),/salt|secret|password|token/)
  const state={op:'state',token:a.token}
  assert.equal(((await hub.call(state)) as Hub).profile.ladder.stars,23)
  await call('kick')
  await assert.rejects(hub.call(state),/重新登录/)
  const login={op:'login',login:'player',password}
  const b=await hub.call(login) as Hub
  await hub.call({op:'queue',token:b.token})
  await call('ban')
  await assert.rejects(hub.call({...state,token:b.token}),/重新登录/)
  await assert.rejects(hub.call(login),/封禁/)
  await call('unban')
  const c=await hub.call(login) as Hub
  const next='next-test-password'
  await call('password',{password:next,confirmation:next})
  await assert.rejects(hub.call({...state,token:c.token}),/重新登录/)
  await assert.rejects(hub.call(login),/账号或密码错误/)
  const user=await hub.call({...login,password:next}) as Hub
  assert.ok(!user.queued)
  const log=await call('log')
  assert.equal(log.events.length,6)
  assert.ok(!JSON.stringify(log).includes(next))
})
