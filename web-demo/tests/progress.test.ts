// 用临时数据库模拟旧账号升级、服务重启和多个设备交替提交。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {platform} from '../server/platform.ts'
import {mergeProgress,validProgress} from '../src/endgameProgress.ts'
const old={'chain-01':{won:true,fails:4},'open-01':{won:false,fails:3}}
const later={'chain-01':{won:false,fails:6},'open-01':{won:true,fails:1}}
const merged={'chain-01':{won:true,fails:6},'open-01':{won:true,fails:3}}
test('进度按稳定编号合并，重传不累加，旧档不倒退',()=>{
  assert.deepEqual(mergeProgress(old,later,old),merged)
  assert.deepEqual(mergeProgress(later,old,later),merged)
  for(const v of [null,[],{'chain-01':{won:true,fails:-1}}, {'open-01':{won:1,fails:2}}, {unknown:{won:true,fails:0}}])assert.ok(!validProgress(v))
})
test('跨端进度仅属于登录账号，空档和旧档都不能清空已通过记录，重启仍保留',async()=>{
  const folder=mkdtempSync(join(tmpdir(),'endgames-'))
  const file=join(folder,'test.sqlite')
  let service=platform(new Map(),file)
  const register=async(login:string)=>(await service.call({op:'register',login,password:'for-test-only',confirmation:'for-test-only'}) as {token:string}).token
  const sync=(token:string,progress:unknown)=>service.call({op:'endgames',progress,token})
  try{
    const a=await register('first'),b=await register('second')
    await assert.rejects(sync('',old))
    await assert.rejects(sync(a,{invalid:{won:true,fails:0}}))
    assert.deepEqual(await sync(a,old),{progress:old})
    assert.deepEqual(await sync(b,{}),{progress:{}})
    service.close()
    service=platform(new Map(),file)
    assert.deepEqual(await sync(a,{}),{progress:old})
    assert.deepEqual(await sync(a,later),{progress:merged})
    assert.deepEqual(await sync(a,old),{progress:merged})
    assert.deepEqual(await sync(b,{}),{progress:{}})
  }finally{service.close();rmSync(folder,{recursive:true,force:true})}
})
