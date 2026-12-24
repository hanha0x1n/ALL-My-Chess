// 终局反馈用同一组实棋验证。捕获准备播放的音轨，媒体能否解码另由浏览器核对。
import {statSync} from 'node:fs'
import {test,afterEach} from 'node:test'
import assert from 'node:assert/strict'
import {move,start,type Game} from '../src/game.ts'
import {begin,advance,blank,creationDefaults} from '../src/variant.ts'
import {announceStep,stopVoice} from '../src/matchAudio.ts'
import {finishSamples} from './feedbackCases.ts'
import {opposite} from '../src/rules/movement.ts'
import {finishes,isMate,mateScene,findFinishes,words} from '../src/tactics.ts'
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
  assert.deepEqual(cues(line),['/voice/stalemate.wav'])
  assert.deepEqual(cues(line,true),['/voice/mate.wav'])
  assert.deepEqual(cues(line,false,false),[])
  for(const mode of ['live','review'] as const)assert.deepEqual(mateScene(g,mode),['stalemate'])
  assert.deepEqual(mateScene(g,'trial'),[])
  assert.equal(mateScene(g,'preview'),undefined)
}
test('开放型第 1、3 关困毙只播一声困毙，沙盘保留普通绝杀',()=>{
  for(const [i,a,b,c,d,e,f] of [[0,84,75,4,5,12,13],[2,75,76,5,14,1,12]] as const){
    const g=initial(levels.open[i]!),h=move(g,a,b)!,k=move(h,c,d)!
    verify([g,h,k,move(k,e,f)!])
  }
})

// 新杀法要从实际最后一手产生。左右翻转、红黑换边均不改变术语。
for(const sample of finishSamples)test('杀法与单播 · '+sample.name,()=>{
  for(const flip of [true,false])for(const swap of [true,false]){
    const map=(p:number)=>(swap?9-Math.floor(p/9):Math.floor(p/9))*9+(flip?8-p%9:p%9)
    const side=(s:Game['turn'])=>swap?opposite(s):s
    const start={turn:side(sample.initial.turn),pieces:sample.initial.pieces.map(p=>({...p,at:map(p.at),side:side(p.side)}))}
    const from=map(sample.steps[0]!),to=map(sample.steps[1]!)
    const after=move(start,from,to)!
    const id=sample.expected[0]!
    assert.equal(words[id],sample.name)
    assert.deepEqual(cues([start,after]),['/voice/'+id+'.wav'])
    assert.deepEqual(cues([start,after],true),['/voice/mate.wav'])
    const matches=sample.expected.filter(k=>k!=='check')
    assert.deepEqual(mateScene(after,'review'),matches)
    assert.deepEqual(mateScene(after,'live'),matches)
    assert.deepEqual(mateScene(after,'trial'),[])
    assert.equal(mateScene(after,'preview'),undefined)
    for(const veil of ['mixed','camp'] as const){
      // 揭棋的士可出宫。先验证能撤走炮架时不算杀，再用己兵堵住额外的出口。
      const exit=id==='palace'?74:id==='smother'?78:undefined
      const v={...begin({...blank(),veil}),...start}
      const play={op:'walk' as const,from,to}
      if(exit!==undefined){
        const escaped=advance(v,play)!
        assert.equal(escaped.end,undefined)
        assert.deepEqual(findFinishes(escaped),[])
        const pawn=setup({27:exit}).pieces.find(p=>p.id===27)!
        v.pieces=[...v.pieces,{...pawn,side:side('red'),at:map(exit)}]
      }
      const next=advance(v,play)!
      assert.deepEqual(cues([v,next]),['/voice/'+id+'.wav'])
    }
  }
})
test('同一马位，马能保贴身車只报列马車，马腿被挡而由另一車保护才报钓鱼马',()=>{
  for(const blocked of [false,true]){
    // 78 的卒能挡住马保車的腿，另一車始终保住贴身車。马封帅前路的另一条腿一直畅通。
    const before=setup({4:3,20:85,0:77,1:69,8:59,11:blocked?78:27},'black')
    const id=blocked?'fish':'horseRook'
    function verifyMate(start:Game,after:Game){
      assert.equal(after.end,'checkmate')
      assert.deepEqual(findFinishes(after),[id])
      assert.deepEqual(cues([start,after]),['/voice/'+id+'.wav'])
      for(const mode of ['live','review'] as const)assert.deepEqual(mateScene(after,mode),[id])
    }
    verifyMate(before,move(before,77,86)!)
    for(const rules of [blank(),creationDefaults(),{...blank(),veil:'camp' as const},{...blank(),veil:'mixed' as const}]){
      const start=rules.veil==='none'?begin(rules,toFen(before)):{...begin(rules),...before}
      verifyMate(start,advance(start,{op:'walk',from:77,to:86})!)
    }
  }
})
// 同一个落点，进底和沿底线平移是两种走法。与对面笑重合时只播海底捞月。
test('海底捞月看末手，压过已有视频的杀法',()=>{
  const before=setup({4:4,20:86,16:77,11:88},'black')
  const moon=move(before,88,87)!
  assert.deepEqual(findFinishes(moon),['moon','face'])
  assert.deepEqual(cues([before,moon]),['/voice/moon.wav'])
  assert.deepEqual(mateScene(moon,'live'),['moon','face'])
  const arrive=move(setup({4:4,20:86,16:77,11:78},'black'),78,87)!
  assert.equal(arrive.end,'checkmate')
  assert.deepEqual(findFinishes(arrive),['face'])
  assert.deepEqual(findFinishes({...moon,last:undefined}),['face'])
  const escape=move(setup({4:3,20:86,11:88},'black'),88,87)!
  assert.equal(escape.end,undefined)
  assert.deepEqual(findFinishes(escape),[])
})
test('天地炮两路可交换，三层遮挡的中炮不参与',()=>{
  const sky=move(setup({4:3,20:85,9:48,10:89,1:67,19:86,22:87},'black'),48,49)!
  assert.deepEqual(findFinishes(sky),['skyEarth','horse'])
  const idle=move(setup({4:3,20:85,9:49,10:80,1:79,19:76,12:67,11:58,21:86},'black'),80,89)!
  assert.deepEqual(findFinishes(idle),['palace'])
})
test('拔簧马要車让腿且参与封路，马自己跳来或車没封路不算',()=>{
  for(const [b,from,to] of [
    [{4:3,20:85,0:50,1:59,19:76,21:84},59,78],
    [{4:3,20:85,0:77,1:78,19:84,21:86,8:74},77,50],
  ] as const){
    const g=move(setup(b,'black'),from,to)!
    assert.equal(g.end,'checkmate')
    assert.deepEqual(findFinishes(g),[])
  }
  const start=setup({4:3,20:85,0:77,1:78,19:84,21:86},'black')
  const g=move(start,77,74)!
  assert.equal(findFinishes(g)[0],'springHorse')
  const free={...begin({...blank(),flags:['freeHorse']}),...g}
  assert.ok(!findFinishes(free).includes('springHorse'))
  for(const veil of ['camp','mixed'] as const){
    const v={...begin({...blank(),veil}),...start}
    const next=advance(v,{op:'walk',from:77,to:74})!
    assert.equal(next.end,undefined)
    assert.ok(advance(next,{op:'walk',from:86,to:78}))
    assert.deepEqual(findFinishes(next),[])
  }
})
test('花心占位子需要明根，暗马和刚翻的马都不认作保护',()=>{
  const bare=move(setup({4:5,20:84,0:76,9:80,11:86},'black'),80,89)!
  assert.equal(bare.end,'checkmate')
  assert.deepEqual(findFinishes(bare),[])
  const crown=move(setup({4:3,20:85,11:77,1:65,9:40,19:84,21:86},'black'),77,76)!
  assert.deepEqual(findFinishes(crown),['crown','double'])
  const hidden={...crown,pieces:crown.pieces.map(p=>p.id===1?{...p,covered:true}:p)}
  const unveiled={...crown,action:{draw:1}}
  for(const g of [hidden,unveiled])assert.deepEqual(findFinishes(g),['double'])
})

test('闷杀必须无应手，铁门栓不需要边相，闲車不能把重炮改成夹车炮',()=>{
  const escape=move(setup({4:3,20:85,17:76,19:86,9:79},'black'),79,88)!
  assert.ok(move(escape,76,87))
  assert.deepEqual(findFinishes(escape),[])
  const bolt=move(setup({4:3,20:85,19:76,18:67,9:40,0:79},'black'),79,88)!
  assert.equal(findFinishes(bolt)[0],'bolt')
  const battery=move(setup({4:3,20:85,0:72,9:82,10:74,19:76},'black'),74,83)!
  assert.equal(findFinishes(battery)[0],'battery')
})
test('夹车炮也可由車将军。非指定马位只报普通绝杀',()=>{
  const reversed=move(setup({4:3,20:85,0:72,9:73,10:74},'black'),72,81)!
  assert.equal(findFinishes(reversed)[0],'clamp')
  const side=move(setup({4:3,20:86,0:73,1:70},'black'),73,82)!
  assert.deepEqual(findFinishes(side),[])
  const center=move(setup({4:3,20:85,0:73,1:59},'black'),73,82)!
  assert.equal(center.end,'checkmate')
  assert.deepEqual(findFinishes(center),[])
})
test('马腿被挡、暗马、刚揭开的马都不贡献专属杀法',()=>{
  const blocked=move(setup({4:3,20:85,0:73,1:69,11:68},'black'),73,82)!
  assert.equal(blocked.end,undefined)
  const fish=move(setup({4:3,20:85,0:73,1:69},'black'),73,82)!
  assert.equal(findFinishes(fish)[0],'fish')
  const hidden={...fish,pieces:fish.pieces.map(p=>p.id===1?{...p,covered:true}:p)}
  const justRevealed={...fish,action:{draw:1}}
  assert.deepEqual(findFinishes(hidden),[])
  assert.deepEqual(findFinishes(justRevealed),[])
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

test('特殊杀法只报名称，普通绝杀只报绝杀，同一杀局进入沙盘仍只报绝杀',()=>{
  for(const [square,voice] of [[24,'fish'],[30,'mate']] as const){
    const g=setup({16:18,17:square,20:86})
    const line=[g,move(g,18,0)!]
    assert.deepEqual(cues(line),['/voice/'+voice+'.wav'])
    assert.deepEqual(cues(line,true),['/voice/mate.wav'])
  }
})

test('每种杀法都有可离线播放的专属片段',()=>{
  for(const id of finishes)assert.ok(statSync(new URL('../public/finales/'+id+'.mp4',import.meta.url)).size>0,id)
})
