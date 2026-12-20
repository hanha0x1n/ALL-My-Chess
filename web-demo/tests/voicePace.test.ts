/// <reference lib="dom" />
// 单独控制播放结束、失败和取消的时序。真实音频与引擎另由 voicePaceFlow.cjs 验证。
import {test,afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {move,start,type Game} from '../src/game.ts'
import {announceStep,stopVoice,voiceFor} from '../src/matchAudio.ts'
import {waitForMove} from '../src/pace.ts'

const audio={
  currentTime:0,
  onended:null as null|(()=>void),
  onerror:null as null|(()=>void),
  pause(){},
  play:()=>Promise.resolve()
}
Object.defineProperty(globalThis,'Audio',{value:class {constructor(){return audio}}})
afterEach(()=>{
  stopVoice()
  audio.currentTime=0
  audio.play=()=>Promise.resolve()
})

function play(voice=true,to=67){
  const g=start(), after=move(g,64,to)!
  announceStep([g,after],1,{voice,sound:false})
  return after
}
function pending(g:Game, signal=new AbortController().signal, remaining=30000){
  return waitForMove(g,performance.now()-2000,signal,remaining)
}

test('搜索和原延时均已结束，剩余时间很少也不能打断本手语音',async()=>{
  const g=play()
  let moved=false
  const waited=pending(g,undefined,300).then(()=>{moved=true})
  await Promise.resolve()
  assert.equal(moved,false)
  audio.onended!()
  await waited
  assert.equal(moved,true)
  assert.equal(voiceFor(g),undefined)
})
test('短播报与反应时间并行，早播完时仍有原来的反应时间',async t=>{
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  const g=play()
  let moved=false
  const waited=waitForMove(g,performance.now(),new AbortController().signal,5000).then(()=>{moved=true})
  t.mock.timers.tick(800)
  audio.onended!()
  await Promise.resolve()
  assert.equal(moved,false)
  t.mock.timers.tick(310)
  await waited
  assert.equal(moved,true)
})
test('关闭开局播报、普通无声着法、不同局面的语音不阻塞电脑',async()=>{
  for(const g of [play(false),play(true,55)]){
    assert.equal(voiceFor(g),undefined)
    await pending(g)
  }
  const sim=play()
  await pending({...sim})
  assert.ok(voiceFor(sim))
})
test('取消等待不必等音频结束，不影响正在播放的语音',async()=>{
  const g=play(),controller=new AbortController()
  const waited=waitForMove(g,performance.now(),controller.signal,40000)
  controller.abort()
  await waited
  assert.ok(voiceFor(g))
  const next=pending(g)
  stopVoice()
  await next
})
test('媒体报错和 play 拒绝都可继续，旧请求迟到不能解锁新着',async()=>{
  const g=play(),waiting=pending(g)
  audio.onerror!()
  await waiting
  let reject!:()=>void
  audio.play=()=>new Promise<void>((_,fail)=>{reject=fail})
  const previous=play()
  const previousWait=pending(previous)
  audio.play=()=>Promise.resolve()
  const next=play()
  reject()
  await previousWait
  assert.ok(voiceFor(next))
  audio.play=()=>Promise.reject(new Error('blocked'))
  const blocked=play()
  await pending(blocked)
  assert.equal(voiceFor(blocked),undefined)
})
test('加载卡住时兜底，持续播放的长语音不会因时长被截断',async t=>{
  t.mock.timers.enable({apis:['setInterval']})
  const g=play()
  const waiting=pending(g)
  audio.currentTime=1.5
  t.mock.timers.tick(4000)
  assert.ok(voiceFor(g))
  t.mock.timers.tick(4000)
  await waiting
  assert.equal(voiceFor(g),undefined)
})
