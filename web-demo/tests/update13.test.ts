// v11.13 手机反馈的局面按交叉点复现，判根与实战落子分别验证。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {advance,begin,blank,blastWarning,creationDefaults,previewAction,repeatCheck,type Variant} from '../src/variant.ts'
import {setup} from './positions.ts'
import {analyse} from '../src/tactics.ts'
import {threats} from '../src/boardView.ts'
import {tacticalBoard} from '../src/tacticalBoard.ts'
const move=(from:number,to:number)=>({op:'walk' as const,from,to})
const walk=(g:Variant,f:number,t:number)=>advance(g,move(f,t))!
test('创造新方案默认禁开局炮打马，普通与主动取消不受影响',()=>{
  assert.equal(walk(begin(creationDefaults()),64,1),undefined)
  assert.ok(walk(begin(blank()),64,1))
})
test('迫击炮禁吃不禁走，只计己方后续五手',()=>{
  let g=walk(begin({...blank(),flags:['mortar']}),64,1)
  for(const [i,[from,to]] of [[64,63],[63,64],[54,45],[56,47],[58,49]].entries()){
    assert.equal(g.pieces.find(p=>p.id===25)?.muted,5-i)
    g=walk(g,i%2?1:0,i%2?0:1)
    if(!i){
      assert.equal(walk(g,64,1),undefined)
      const unmuted={...g,pieces:g.pieces.map(q=>({...q,muted:undefined}))}
      assert.ok(walk(unmuted,64,1))
    }
    g=walk(g,from!,to!)
  }
  assert.ok(!g.pieces.find(p=>p.id===25)?.muted)
})
test('任一参与者在对方半场均不能合成',()=>{
  const g=begin({...blank(),flags:['rh']})
  g.pieces=g.pieces.map(p=>p.at===81?{...p,at:36}:p)
  for(const [from,to] of [[36,82],[82,36]] as const)assert.equal(advance(g,{op:'merge',from,to}),undefined)
})
test('图三四 黑马有炮生根，卒引信不能预先扣减，爆炸露将提前提示',()=>{
  const g=begin({...blank(),flags:['bomb','aa']})
  g.pieces=setup({0:0,2:2,3:3,4:4,5:5,6:6,8:25,9:19,1:20,7:24,11:27,12:29,13:31,14:33,15:35,16:81,17:65,18:83,19:84,20:85,22:87,24:88,25:67,27:54,28:56,29:58,30:60,31:62}).pieces
  g.pieces.find(p=>p.at===84)!.extra='advisor'
  g.pieces.find(p=>p.at===31)!.bomb=2
  const n=walk(g,88,25)
  assert.match(blastWarning(n),/黑方卒.*自爆.*被将/)
  assert.equal(tacticalBoard(n).captureInfo(n.pieces,25,24)?.root,'protected')
  assert.ok(!threats(n,'red').has(24))
  assert.ok(!analyse(g,n,11).hits.includes('skewer'))
  assert.ok(previewAction(n,move(4,13)))
  const ready=walk(n,27,36)
  assert.match(blastWarning(ready),/红方本手结束后自爆.*黑方会被将/)
  const blast=walk(ready,54,45)
  assert.ok(blast.checked&&blast.turn==='black'&&blast.fx.some(e=>e.kind==='burst'))
  n.pieces.find(p=>p.at===31)!.bomb=2
  assert.ok(previewAction(n,move(4,13)))
  assert.match(blastWarning(n),/2 回合/)
})
test('图五 車隔将抽車优先再将，身后有阻挡不报',()=>{
  const g=begin({...blank(),flags:['aa']})
  g.pieces=setup({0:3,4:5,1:12,5:23,11:36,15:44,16:25,24:32,27:54,29:58,31:62,25:67,19:84,20:85,18:83,22:87}).pieces
  const n=walk(g,25,7)
  assert.equal(analyse(g,n,55,{...g,turn:'black',checked:true}).main,'pinRook')
  n.pieces.push({...n.pieces.find(p=>p.at===36)!,id:99,at:4})
  assert.ok(!analyse(g,n,55).hits.includes('pinRook'))
})
test('揭棋 只让此前已经公开的马和車参与抽子',()=>{
  const g=begin({...blank(),veil:'camp'})
  g.pieces=setup({4:4,20:84,0:0,17:30}).pieces
  const n={...g,pieces:setup({4:4,20:84,0:0,17:11}).pieces,turn:'black' as const,last:move(30,11),action:move(30,11),checked:true}
  assert.equal(analyse(g,n,33).main,'pinRook')
  assert.equal(analyse(g,{...n,action:{...n.action,draw:17}} as Variant,33).main,'check')
  n.pieces.find(p=>p.at===0)!.covered=true
  assert.equal(analyse(g,n,33).main,'stable')
})
for(const veil of ['camp','mixed','none'] as const)test(veil+' 单方长将必须变招，不判循环和棋',()=>{
  let g=begin({...blank(),veil})
  g.pieces=setup({4:3,20:85,16:13,29:49}).pieces
  for(let i=0;i<2;i++)for(const [f,t] of [[13,12],[3,4],[12,13],[4,3]] as const)g=walk(g,f,t)
  assert.equal(g.end,undefined)
  assert.equal(g.mustVary,'red')
  assert.ok(repeatCheck(g,move(13,12)))
  assert.equal(walk(g,13,12),undefined)
  assert.ok(walk(g,13,22))
})
