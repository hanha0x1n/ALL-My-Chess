// 从标准开局复现边炮截图，分别验证普通对局、两种揭棋和创造玩法。
// 每次调用播报只读公开局面，不能替守方落子、揭牌或使用技能。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start,legalMoves,move,type Game} from '../src/game.ts'
import {opposite} from '../src/rules/movement.ts'
import {analyse,voiceCue} from '../src/tactics.ts'
import {actions,afterSkill,advance,begin,blank,variantReplay,type Play} from '../src/variant.ts'
import {toFen} from '../src/positionCode.ts'
import {threats} from '../src/boardView.ts'
import {setup} from './positions.ts'

const line=[[54,45,27],[25,43,10],[81,54,16],[43,41],[64,55,25],[41,36]] as const
const history:Game[]=[start()]
for(const [from,to] of line)history.push(move(history.at(-1)!,from,to)!)

test('截图中红兵 45 吃 36 黑炮可保俥，红黑镜像都不提示打死車',()=>{
  for(const reverse of [false,true]){
    const at=(i:number)=>reverse?89-i:i
    const before=history.at(-2)!
    const prev=reverse?{turn:opposite(before.turn),pieces:before.pieces.map(p=>({...p,side:opposite(p.side),at:at(p.at)}))}:before
    const g=move(prev,at(41),at(36))!
    const old=JSON.stringify(g)
    const rook=at(54)
    assert.equal(threats(g,g.turn).get(rook),'danger')
    const paths=legalMoves(g,rook)
    assert.equal(paths.length,3)
    for(const {to} of paths)assert.equal(threats(move(g,rook,to)!,g.turn).get(to),'danger')
    const cue=analyse(prev,g,6)
    assert.deepEqual(cue.hits,[])
    assert.equal(voiceCue(cue,true),undefined)
    assert.equal(JSON.stringify(g),old)
    const saved=move(g,at(45),at(36))!
    assert.equal(threats(saved,g.turn).has(rook),false)
    assert.equal(analyse(g,saved,7).main,'take')
  }
})

for(const veil of ['camp','mixed','none'] as const){
  test(veil+' 兵吃炮能救俥，战术试走不改变公开棋谱',()=>{
    const list:Play[]=line.map(([from,to,draw])=>({op:'walk',from,to,draw:veil==='none'?undefined:draw}))
    const frames=variantReplay({...blank(),veil,flags:['advisor']},undefined,list,null)
    const g=frames.at(-1)!
    const old=JSON.stringify(g)
    assert.equal(analyse(frames.at(-2)!,g,6).hits.includes('trap'),false)
    assert.equal(JSON.stringify(g),old)
    assert.ok(advance(g,{op:'walk',from:45,to:36}))
  })
}

for(const flag of ['freeze','mute','borrow','rh'] as const){
  test('创造技能或合成可解围 '+flag,()=>{
    // 角車的两条马腿都被堵住。借马时由 4 号黑砲跳到 11 吃傌救車。
    const layout:Record<number,number>={4:5,0:0,1:1,7:9,17:30}
    if(flag==='borrow')layout[9]=4
    const fen=toFen(setup(layout))
    const attack:Play={op:'walk',from:30,to:11}
    const plain=begin({...blank(),flags:['advisor']},fen)
    assert.ok(analyse(plain,advance(plain,attack)!,25).hits.includes('trap'))
    const prev=begin({...blank(),flags:[flag]},fen)
    if(flag==='borrow')prev.pieces=prev.pieces.map(p=>p.at===4?{...p,borrowed:true}:p)
    const g=advance(prev,attack)!
    const old=JSON.stringify(g)
    assert.equal(analyse(prev,g,25).hits.includes('trap'),false)
    assert.equal(JSON.stringify(g),old)
    const rescued=flag==='borrow'?advance(g,{op:'walk',from:4,to:11})!:
      flag==='rh'?advance(g,{op:'merge',from:0,to:1})!:
      afterSkill(advance(g,actions(g).next().value!)!,{op:flag,from:11,to:11})!
    assert.equal(threats(rescued,'black').has(flag==='rh'?1:0),false)
  })
}
