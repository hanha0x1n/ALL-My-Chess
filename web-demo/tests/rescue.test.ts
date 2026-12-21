// 从标准开局复现边炮截图，分别验证普通对局、两种揭棋和创造玩法。
// 每次调用播报只读公开局面，不能替守方落子、揭牌或使用技能。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {start,legalMoves,move,type Game} from '../src/game.ts'
import {opposite} from '../src/rules/movement.ts'
import {analyse,voiceCue} from '../src/tactics.ts'
import {actions,afterSkill,beforeSkill,advance,begin,blank,variantReplay,type Play} from '../src/variant.ts'
import {fromFen,toFen} from '../src/positionCode.ts'
import {threats} from '../src/boardView.ts'
import {setup} from './positions.ts'

// 第 24 手，黑炮从 19 退到 10，隔中士打 14 的红俥。红中炮可将军，但吃不到 10 的炮。
// 对照局改变黑方的应将选择。后续能怎么应将不参与判定。
const trapped='r1b1kabr1/4aR3/1cn2c3/p1p1p3p/6p2/1CPN5/P3P1n1P/4C1N2/R8/2BAKAB2 b'
const otherReplies='r1brkab2/4aR3/1c3c3/p1p1p3p/6p2/1CPN5/P3P1n1P/4C1N2/R8/2BAKAB2 b'
for(const fen of [trapped,otherReplies]){
  const example=fen===trapped?'第 24 手截图':'改变应将选择'
  test(example+'，普通棋及红黑对调',()=>{
    const source=fromFen(fen)
    for(const reverse of [false,true]){
      const at=(i:number)=>reverse?89-i:i
      const prev=reverse?{turn:opposite(source.turn),pieces:source.pieces.map(p=>({...p,side:opposite(p.side),at:at(p.at)}))}:source
      const g=move(prev,at(19),at(10))!
      const snapshot=JSON.stringify(g)
      const checking=move(g,at(67),at(31))!
      assert.ok(checking.checked)
      assert.equal(legalMoves(g,at(14)).length,6)
      assert.ok(!legalMoves(g).some(step=>step.to===at(10)))
      const cue=analyse(prev,g,24)
      assert.deepEqual(cue.hits,['trap'])
      assert.equal(voiceCue(cue,true),'trap')
      assert.equal(voiceCue(cue,false),undefined)
      assert.equal(JSON.stringify(g),snapshot)
    }
  })
  for(const veil of ['camp','mixed','none'] as const){
    test(veil+' 明子局面不推演反将 '+example,()=>{
      // 揭棋取已全部公开的局面，不给播报器传入暗子底牌。
      const base=begin({...blank(),flags:['advisor']},fen)
      const prev={...base,rules:{...base.rules,veil},ply:23}
      const g=advance(prev,{op:'walk',from:19,to:10})!
      assert.equal(analyse(prev,g,24).main,'trap')
    })
  }
}
test('同一盘棋红炮有架可直接打掉刚退的黑炮，不报打死車',()=>{
  const prev=fromFen(trapped.replace('p1p1p3p','pPp1p3p').replace('1CPN5','1C1N5'))
  const g=move(prev,19,10)!
  assert.ok(move(g,46,10))
  assert.equal(analyse(prev,g,24).main,undefined)
})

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

for(const flag of ['freeze','mute','rh'] as const){
  test('只判当前棋位，未使用的技能或合成不影响播报 '+flag,()=>{
    // 角車两条马腿被堵。走后定身、禁吃或本手合成仍可能救車。
    const layout:Record<number,number>={4:5,0:0,1:1,7:9,17:30}
    const fen=toFen(setup(layout))
    const attack:Play={op:'walk',from:30,to:11}
    const plain=begin({...blank(),flags:['advisor']},fen)
    assert.ok(analyse(plain,advance(plain,attack)!,25).hits.includes('trap'))
    const prev=begin({...blank(),flags:[flag]},fen)
    const g=advance(prev,attack)!
    const old=JSON.stringify(g)
    assert.equal(analyse(prev,g,25).main,'trap')
    assert.equal(JSON.stringify(g),old)
    const rescued=flag==='rh'?advance(g,{op:'merge',from:0,to:1})!:
      afterSkill(advance(g,actions(g).next().value!)!,{op:flag,from:11,to:11})!
    assert.equal(threats(rescued,'black').has(flag==='rh'?1:0),false)
  })
}

test('未来可借車塞马腿也不影响当前的打死車',()=>{
  const fen=toFen(setup({4:5,0:0,1:1,7:9,17:30,11:46}))
  for(const canBorrow of [false,true]){
    const prev=begin({...blank(),flags:canBorrow?['borrowRook']:['advisor']},fen)
    const g=advance(prev,{op:'walk',from:30,to:11})!
    assert.equal(analyse(prev,g,25).main,'trap')
    if(!canBorrow)continue
    const loan=beforeSkill(g,{op:'borrowRook',from:46,to:46})!
    const rescued=advance(loan,{op:'walk',from:46,to:10})!
    assert.equal(threats(rescued,'black').has(0),false)
  }
})
