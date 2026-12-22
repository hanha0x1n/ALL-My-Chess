/// <reference lib="dom" />
// 在播报入口核对实际选择的音频文件。浏览器回归另行监听 playing，验证文件能够播放。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import type {Game} from '../src/game.ts'
import {announceStep,playMateSuffix} from '../src/matchAudio.ts'
import {sandbox,choose,undo} from '../src/session.ts'
import {advance,begin,blank,variantReplay,type Play} from '../src/variant.ts'
import {framesFor,samples} from './feedbackCases.ts'
import {finishes,type Cue} from '../src/tactics.ts'
import {setup} from './positions.ts'
import {toFen} from '../src/positionCode.ts'

const played:string[]=[]
class Recorder {
  src=''
  pause(){}
  onended?:()=>void
  async play(){played.push(this.src);this.onended?.()}
}
// node --test 为本文件单独建进程。记录播放请求，连短暂开始后又被覆盖的重复语音也能发现。
Object.defineProperty(globalThis,'Audio',{value:Recorder,configurable:true})
function verify(line:Game[],expected:readonly Cue[],prior?:Game,label=''){
  const saved=JSON.stringify(line)
  for(const voice of [true,false]){
    played.length=0
    const info=announceStep(line,line.length-1,{voice,sound:false},prior)
    const cue=voice?expected[0]:expected.find(x=>['check','again','rook','advisor','elephant','take'].includes(x))
    assert.deepEqual(info?.hits,expected,label)
    const named=voice&&info?.mates[0]
    if(named){
      assert.deepEqual(played,['/voice/'+named+'.wav'],label)
      playMateSuffix(named)
    }
    assert.deepEqual(played,cue?['/voice/'+cue+'.wav',...(named?['/voice/mate.wav']:[])]:[],label)
  }
  assert.equal(JSON.stringify(line),saved,label)
}

for(const creative of [false,true])test((creative?'创造规则':'普通规则')+' · 全部标注逐手核对单播、战术开关与沙盘入口',()=>{
  for(const sample of samples){
    const normal=framesFor(sample)
    // 人工小局面中有些故意越过摆棋限制。保留原样，走子仍走实际的变体引擎。
    // 允许马炮合成，这组棋例没有实际合成，也没有因此多出解围手段。
    const history=[{...begin({...blank(),flags:['hc']}),...sample.initial}]
    if(creative)for(const frame of normal.slice(1)){
      const next=advance(history.at(-1)!,{...frame.last!,op:'walk'})
      assert.ok(next,sample.name)
      history.push(next)
    }
    const line=creative?history:normal
    verify(line,sample.expected,undefined,sample.name)
    verify(line.slice(-2),sample.expected,line.at(-3),sample.name+' · 沙盘首手')
  }
})

test('海底捞月优先于双車错，沙盘只播通用绝杀，实战保留杀法',()=>{
  assert.deepEqual(finishes.slice(0,2),['moon','stagger'])
  for(const name of ['海底捞月','双車错兼对面笑','红方重炮']){
    const sample=samples.find(s=>s.name===name)!
    const line=framesFor(sample)
    played.length=0
    announceStep(line,line.length-1,{voice:true,sound:false},undefined,true)
    assert.deepEqual(played,['/voice/mate.wav'])
    played.length=0
    announceStep(line,line.length-1,{voice:false,sound:false},undefined,true)
    assert.deepEqual(played,[])
    verify(line,sample.expected)
  }
})

test('沙盘进入后实战多走一手，推演、悔棋重走和预设棋谱首手仍报再将',()=>{
  const line=framesFor(samples.find(s=>s.name==='同方再将')!)
  const next=line.pop()!
  const trial=sandbox(line.at(-1)!,line.at(-2))
  line.push(next)
  for(let i=0;i<2;i++){
    const {from,to}=next.last!
    choose(trial,from)
    assert.equal(choose(trial,to),'moved')
    verify(trial.history,['again'],trial.prior)
    assert.ok(undo(trial))
  }
  verify(line.slice(-2),['again'],line.at(-3))
})

test('终局回放沿用认输、和棋、超时之前那一步的战术，保留终局锁定',()=>{
  const h=framesFor(samples.find(s=>s.name==='截图 · 边炮打死有根黑車')!)
  for(const end of ['resign','agreement','step-time','game-time'] as const){
    const final={...h.at(-1)!,end,winner:end==='agreement'?undefined:'red' as const}
    verify([...h.slice(0,-1),final],['trap'])
    assert.equal(final.end,end)
  }
  played.length=0
  assert.equal(announceStep(h,0,{voice:true,sound:false}),undefined)
  assert.deepEqual(played,[])
})

for(const veil of ['camp','mixed'] as const){
  const game=(list:[number,number,number?,number?][])=>variantReplay({...blank(),veil},undefined,
    list.map(([from,to,draw,taken]):Play=>({from,to,draw,taken,op:'walk'})),null)
  test(veil+' · 旧炮路在揭面换编号后不能与新俥路凑成闪击',()=>{
    // 64 的暗炮隔 19 攻击 1 的黑马，移到 55 揭成炮后仍攻击这匹马。只新增 63 俥攻 67 马。
    const h=game([[81,63,16],[25,43,7],[62,53,31],[43,60,undefined,30],[53,44],[60,67],[64,55,25]])
    verify(h,[])
    verify(h.slice(-2),[],h.at(-3))
  })
  test(veil+' · 兵能救俥，暗子可误伤解围，连续将军只播再将',()=>{
    const h=game([[54,45,27],[25,43,10],[81,54,16],[43,41],[64,55,25],[41,36],[45,36]])
    verify(h.slice(0,-1),[])
    verify(h,['take'])
    const edge=game([[70,52,26],[0,18,0],[52,45]])
    assert.ok(advance(edge.at(-1)!,{op:'walk',from:18,to:19,taken:9},true))
    verify(edge,[])
    const again=game([[54,45,27],[25,22,9],[62,53,31],[31,40,10],[87,67,16],[22,58,undefined,17]])
    verify(again,['again','take'])
    verify(again.slice(-2),['again','take'],again.at(-3))
  })
}

test('合成保留已有攻击，同时放出两条新攻击才报闪击',()=>{
  for(const to of [34,42]){
    const fen=toFen(setup({16:45,17:47,10:49,4:5,24:61,9:to}))
    const h=variantReplay({...blank(),flags:['rh']},fen,[{from:47,to:61,op:'merge'}],null)
    verify(h,to===34?[]:['reveal'])
  }
})
