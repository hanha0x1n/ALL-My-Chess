// v2.12.1 的视角、棋谱、灯光、支招与独立沙盘回归。
import { test } from 'node:test'
import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { canSuggest, orient, threats } from '../src/boardView.ts'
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
  strictEqual(notation(setup({0:27},'black'),{from:27,to:9}),'車1退2')
  strictEqual(notation(g,{from:1,to:20}),'马2进3')
})
test('同路棋子以前后区分，方向跟随阵营', () => {
  strictEqual(notation(setup({16:45,24:63}),{from:45,to:46}),'前車平八')
  strictEqual(notation(setup({0:45,8:63},'black'),{from:45,to:46}),'后車平2')
  strictEqual(notation(setup({27:9,28:18,29:27}),{from:18,to:19}),'中兵平八')
})
test('灯光覆盖双方合法吃子，受牵制不能吃时不亮，翻转交换颜色', () => {
  const g = start()
  const red = threats(g,'red'), black = threats(g,'black')
  strictEqual(red.size,4)
  for (const at of [1,7,82,88]) {
    strictEqual(red.get(at),at<9?'opportunity':'danger')
    ok(red.get(at)!==black.get(at))
  }
  strictEqual(threats(setup({20:85,16:49,1:47}),'red').has(47),false)
  strictEqual(threats(setup({20:85,16:49,1:47,27:58}),'red').get(47),'opportunity')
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
