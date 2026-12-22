// 终局反馈用同一组实棋验证。捕获准备播放的音轨，媒体能否解码另由浏览器核对。
import {test,afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {move,start,type Game} from '../src/game.ts'
import {begin,advance,blank,creationDefaults} from '../src/variant.ts'
import {announceStep,stopVoice} from '../src/matchAudio.ts'
import {isMate,mateScene} from '../src/tactics.ts'
import {initial,levels} from '../src/endgames.ts'
import {redMate,setup} from './positions.ts'
import {toFen} from '../src/positionCode.ts'
const clips:string[]=[]
Object.defineProperty(globalThis,'Audio',{value:class{
  src=''
  currentTime=0
  pause(){}
  async play(){clips.push(this.src)}
}})
afterEach(stopVoice)
function cues(line:Game[],trial=false,voice=true){
  clips.length=0
  announceStep(line,line.length-1,{voice,sound:false},undefined,trial)
  stopVoice()
  return [...clips]
}
function verify(line:Game[]){
  const g=line.at(-1)!
  assert.equal(g.end,'stalemate')
  assert.deepEqual(cues(line),['/voice/mate.wav'])
  assert.deepEqual(cues(line,true),['/voice/mate.wav'])
  assert.deepEqual(cues(line,false,false),[])
  for(const mode of ['live','review','trial'] as const)assert.deepEqual(mateScene(g,mode),[])
  assert.equal(mateScene(g,'preview'),undefined)
}
test('开放型第 1、3 关困毙只播一声绝杀与通用动画',()=>{
  for(const [i,a,b,c,d,e,f] of [[0,84,75,4,5,12,13],[2,75,76,5,14,1,12]] as const){
    const g=initial(levels.open[i]!),h=move(g,a,b)!,k=move(h,c,d)!
    verify([g,h,k,move(k,e,f)!])
  }
})
test('普通、自定义、创造与两种揭棋明子残局共用相同的困毙反馈',()=>{
  const g=setup({16:23})
  verify([g,move(g,23,14)!])
  for(const rules of [blank(),creationDefaults(),{...blank(),veil:'camp' as const},{...blank(),veil:'mixed' as const}]){
    const before=rules.veil==='none'?begin(rules,toFen(g)):{...begin(rules),pieces:g.pieces}
    const after=advance(before,{op:'walk',from:23,to:14})!
    verify([before,after])
  }
})
test('正式重炮和前进回放可播专属视频，沙盘只有绝杀，预览和非杀棋终局不播绝杀',()=>{
  const frames=[start()]
  for(let i=0;i<redMate.length;i+=2)frames.push(move(frames.at(-1)!,redMate[i]!,redMate[i+1]!)!)
  const g=frames.at(-1)!
  assert.deepEqual(cues(frames),['/voice/battery.wav'])
  assert.deepEqual(cues(frames,true),['/voice/mate.wav'])
  assert.ok(!cues(frames,false,false).includes('/voice/battery.wav'))
  assert.equal(mateScene(g,'live')?.[0],'battery')
  assert.equal(mateScene(g,'review')?.[0],'battery')
  assert.deepEqual(mateScene(g,'trial'),[])
  assert.equal(mateScene(g,'preview'),undefined)
  for(const end of ['resign','goal','agreement','material','step-time','game-time','repetition','no-capture','long-chase'] as const){
    const other={...g,end}
    assert.equal(isMate(other),false)
    assert.equal(mateScene(other,'live'),undefined)
    assert.ok(!cues([...frames.slice(0,-1),other]).some(c=>/mate|battery/.test(c)))
  }
})
