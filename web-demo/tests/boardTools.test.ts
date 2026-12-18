// v2.12.1 的视角、棋谱、灯光、支招与独立沙盘回归。
import { test } from 'node:test'
import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { canSuggest, orient, threats, moveHints } from '../src/boardView.ts'
import { notation } from '../src/notation.ts'
import { suggest } from '../src/advice.ts'
import { move, start, legalMoves } from '../src/game.ts'
import { createSession, current, choose, sandbox, undo } from '../src/session.ts'
import { quietLine, redMate, blackMate, setup } from './positions.ts'

test('翻转 90 个点与棋局无关，反向映射恢复', () => {
  for (let n=0;n<90;n++) {
    strictEqual(orient(n),n)
    strictEqual(orient(n,true),89-n)
    strictEqual(orient(orient(n,true),true),n)
  }
})
test('木质棋面俥傌，回放按本方记路，斜走写落点路数', () => {
  const g = start()
  strictEqual(g.pieces.find(p=>p.at===81)?.name,'俥')
  strictEqual(g.pieces.find(p=>p.at===82)?.name,'傌')
  strictEqual(notation(g,{from:82,to:65}),'马八进七')
  strictEqual(notation(g,{from:64,to:67}),'炮八平五')
  strictEqual(notation(g,{from:54,to:45}),'兵九进一')
  strictEqual(notation(setup({16:45}),{from:45,to:51}),'車九平三')
  strictEqual(notation(setup({0:27},'black'),{from:27,to:9}),'車一退二')
  strictEqual(notation(g,{from:1,to:20}),'马二进三')
})
test('同路棋子以前后区分，方向跟随阵营', () => {
  strictEqual(notation(setup({16:45,24:63}),{from:45,to:46}),'前車平八')
  strictEqual(notation(setup({0:45,8:63},'black'),{from:45,to:46}),'后車平二')
  strictEqual(notation(setup({27:9,28:18,29:27}),{from:18,to:19}),'中兵平八')
})
test('开局双方马都有真根，能吃但不亮威胁灯', () => {
  const g=start()
  for (const side of ['red','black'] as const) {
    strictEqual(threats(g,side).size,0)
    ok(legalMoves({...g,turn:side}).some(m=>[1,7,82,88].includes(m.to)))
  }
})
test('一根可防两攻，受牵制的假根不能回吃', () => {
  const one=setup({0:2,1:38,16:36})
  strictEqual(threats(one,'red').has(38),false)
  const two=setup({0:2,1:38,16:36,24:56})
  strictEqual(threats(two,'red').has(38),false)
  strictEqual(threats(two,'black').has(38),false)
  const bare=setup({1:38,16:36,24:56})
  strictEqual(threats(bare,'red').get(38),'opportunity')
  strictEqual(threats(bare,'black').get(38),'danger')
  strictEqual(threats(setup({0:2,1:38,16:36,24:56,8:44}),'red').has(38),false)
  // 黑車被红俥钉在将前，不能从 40 横移到 38 回吃。
  strictEqual(threats(setup({0:40,1:38,16:36,24:76}),'red').get(38),'opportunity')
  strictEqual(threats(setup({20:85,16:49,1:47}),'red').has(47),false)
  strictEqual(threats(setup({20:85,16:49,1:47,27:58}),'red').get(47),'opportunity')
})
test('被将时只提示可吃的弃車，解将后恢复其它威胁',()=>{
  const g=setup({0:75,16:68,24:27,11:36,20:85,4:3},'black')
  ok(threats(g,'red').has(36))
  const check=move(g,75,76)!
  ok(check.checked)
  deepStrictEqual([...threats(check,'red')],[[76,'opportunity']])
  deepStrictEqual([...threats(check,'black')],[[76,'danger']])
  const after=move(check,85,76)!
  ok(threats(after,'red').has(36))
})
test('将军子无法被合法吃掉时只保留将帅警示，闪将不误标刚移开的子',()=>{
  const g=setup({0:75,24:27,11:36,20:85,4:3,8:77},'black')
  const check=move(g,75,76)!
  ok(check.checked)
  strictEqual(threats(check,'red').size,0)
  const discovered=move(setup({0:49,1:67,4:3,20:85,16:50},'black'),67,48)!
  ok(discovered.checked)
  strictEqual(threats(discovered,'red').size,0)
})
test('推演 20 手再逐手撤回，实战的选中、历史和无吃子计数保持不变', () => {
  const seq = quietLine(21)
  const live = createSession()
  const first = seq[1]!.last!
  choose(live,first.from); choose(live,first.to)
  choose(live,seq[2]!.last!.from)
  const saved = structuredClone(live)
  const branch = sandbox(current(live))
  strictEqual(undo(branch),false)
  for (const g of seq.slice(2)) {
    choose(branch,g.last!.from)
    strictEqual(choose(branch,g.last!.to),'moved')
  }
  strictEqual(branch.history.length,21)
  deepStrictEqual(current(branch).pieces,seq[21]!.pieces)
  for (let i=0;i<20;i++) strictEqual(undo(branch),true)
  strictEqual(undo(branch),false)
  deepStrictEqual(live,saved)
})
for (const [color,line] of [['red',redMate],['black',blackMate]] as const) {
  test(color+' 支招识别一步杀，实战锁定，沙盘将死后可悔棋', () => {
    const live = createSession()
    for (const n of line.slice(0,-2)) choose(live,n)
    const g = current(live)
    const original = structuredClone(g)
    strictEqual(canSuggest(g,color),true)
    const tip = suggest(g)!
    deepStrictEqual(g,original)
    strictEqual(move(g,tip.from,tip.to)?.winner,color)
    const trial = sandbox(g)
    for (const s of [live,trial]) {
      choose(s,tip.from); choose(s,tip.to)
      strictEqual(suggest(current(s)),undefined)
      strictEqual(threats(current(s),color).size,0)
    }
    strictEqual(undo(live),false)
    strictEqual(undo(trial),true)
  })
}
test('被将时支招必须解将，当前视角不轮到自己则禁用', () => {
  const g = setup({20:85,0:49,16:45,24:54})
  strictEqual(canSuggest(g,'black'),false)
  const tip = suggest(g)!
  ok(legalMoves(g).some(m=>m.from===tip.from && m.to===tip.to))
})

test('落点区分直接回吃、安全平炮和非法点，计算不改变实战',()=>{
  const g=start()
  const hints=moveHints(g,64)
  strictEqual(hints.get(1),'risky')
  strictEqual(hints.get(67),'safe')
  strictEqual(hints.has(47),false)
  deepStrictEqual(g,start())
})
test('走后才判断空点风险，排除被牵制的攻击和送将走法',()=>{
  strictEqual(moveHints(setup({0:2,16:36}),36).get(38),'risky')
  strictEqual(moveHints(setup({0:2,16:36,24:56}),36).get(38),'safe')
  strictEqual(moveHints(setup({0:40,1:38,16:36,24:76}),36).get(38),'safe')
  strictEqual(moveHints(setup({20:85,16:49,1:47}),49).has(47),false)
})

test('黑砲退底线有車和馬保护，退到相邻无根点仍有风险',()=>{
  // 用十三手合法走法还原反馈局面。7 号点能被红俥吃到，黑車与黑馬分别能回吃。
  let g=start()
  for (const [from,to] of [[70,52],[19,22],[64,65],[1,18],[65,70],[25,70],[52,53],[22,58],[88,69],[7,26],[69,58],[31,40],[89,88]] as const)
    g=move(g,from,to)!
  const hints=moveHints(g,70)
  strictEqual(hints.size,16)
  strictEqual(hints.get(7),'safe')
  strictEqual(hints.get(16),'risky')
  const after=move(g,70,7)!
  const taken=move(after,88,7)!
  ok(move(taken,8,7))
  ok(move(taken,26,7))
  strictEqual(threats(after,'black').has(7),false)
  strictEqual(threats(move(g,70,16)!,'black').get(16),'danger')
})
test('单車生根可退砲，保护子若被牵制则不能充当真根',()=>{
  strictEqual(moveHints(setup({8:8,10:70,24:88},'black'),70).get(7),'safe')
  strictEqual(moveHints(setup({10:70,24:88},'black'),70).get(7),'risky')
  // 56 号俥若向上回吃，会放开 54 号黑車对 58 号帅的攻击。
  strictEqual(moveHints(setup({0:2,4:3,8:54,16:36,20:58,24:56}),36).get(38),'risky')
})

test('同级俥車有根互换，双方视角的被保护子都不亮灯，落点为绿',()=>{
  for (const side of ['red','black'] as const) {
    const g=side==='red' ? setup({0:2,16:36,24:56}) : setup({16:20,0:36,8:56},'black')
    strictEqual(moveHints(g,36).get(38),'safe')
    const next=move(g,36,38)!
    strictEqual(threats(next,side).has(38),false)
    strictEqual(threats(next,next.turn).has(38),false)
  }
})
test('被将只考虑直接将军子，同级兑車有根不亮，无根才亮',()=>{
  const g=setup({0:75,8:77,16:67,24:27,11:36,20:85,4:3},'black')
  const check=move(g,75,76)!
  ok(check.checked)
  deepStrictEqual([...threats(check,'red')],[])
  const loose=move(setup({0:75,16:67,24:27,11:36,20:85,4:3},'black'),75,76)!
  deepStrictEqual([...threats(loose,'red')],[[76,'opportunity']])
  const taken=move(check,67,76)!
  ok(move(taken,77,76))
})

test('低级子吃有根马炮也亮，有根同级交换和高换低不亮',()=>{
  for (const id of [1,9]) {
    const rooted={0:2,[id]:38}
    const pawn=setup({...rooted,27:47})
    strictEqual(threats(pawn,'red').get(38),'opportunity')
    strictEqual(threats(pawn,'black').get(38),'danger')
    strictEqual(threats(setup({...rooted,17:55}),'red').has(38),false)
    strictEqual(threats(setup({...rooted,16:36}),'red').has(38),false)
  }
  strictEqual(threats(setup({0:2,11:38,27:47}),'red').has(38),false)
})
