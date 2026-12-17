// v1.6 和 v1.7 的操作测试。直接模拟交叉点编号，不依赖 Vue 或浏览器。
// 重点检查选子不计步、历史可恢复、终局锁定及多轮操作的一致性。
import { test } from 'node:test'
import { deepStrictEqual, strictEqual } from 'node:assert'
import { canUndo, choose, createSession, current, undo } from '../src/session.ts'
import { legalMoves } from '../src/game.ts'
import { redMate, blackMate, quietLine } from './positions.ts'
import { isPosition } from '../src/coordinates.ts'

test('未选子时点击空点或对方，只提示先选己方棋子', () => {
  const s = createSession()
  for (const at of [45, 0, 19]) {
    strictEqual(choose(s, at), 'ignored')
    strictEqual(s.needsSelection, true)
    strictEqual(s.selected, null)
    strictEqual(s.history.length, 1)
  }
  choose(s, 64)
  strictEqual(s.needsSelection, false)
})

test('连续换选只保留最后一枚，再点原处取消，始终没有走子', () => {
  const s = createSession()
  for (const at of [64, 70, 81, 85, 64]) {
    strictEqual(choose(s, at), 'selected')
    strictEqual(s.selected, at)
  }
  for (const at of [-1, 90, 0.5, NaN]) {
    strictEqual(choose(s, at), 'ignored')
    strictEqual(s.selected, 64)
  }
  strictEqual(choose(s, 64), 'cancelled')
  strictEqual(undo(s), false)
  deepStrictEqual(s, createSession())
})

test('黑方能选中 0 号点，换选和吃子后能逐步恢复被吃身份与上一步', () => {
  const s = createSession()
  choose(s, 64)
  choose(s, 67)
  const before = structuredClone(current(s))
  choose(s, 8)
  choose(s, 0)
  strictEqual(s.selected, 0)
  strictEqual(choose(s, 67), 'illegal')
  strictEqual(s.selected, 0)
  deepStrictEqual(current(s), before)
  choose(s, 25)
  strictEqual(choose(s, 88), 'moved')
  strictEqual(current(s).pieces.length, 31)
  strictEqual(current(s).pieces.find(p => p.at === 88)?.id, 10)
  strictEqual(current(s).pieces.some(p => p.id === 23), false)
  deepStrictEqual(current(s).last, { from: 25, to: 88 })
  strictEqual(current(s).turn, 'red')
  choose(s, 70)
  strictEqual(undo(s), true)
  strictEqual(s.selected, null)
  deepStrictEqual(current(s), before)
  undo(s)
  deepStrictEqual(s, createSession())
})

test('双方重炮将死后锁盘，悔棋和继续走子都无效，重开得到独立新局', () => {
  for (const sequence of [redMate, blackMate]) {
    const s = createSession()
    for (const at of sequence) choose(s, at)
    strictEqual(current(s).winner, sequence === redMate ? 'red' : 'black')
    const final = structuredClone(s)
    strictEqual(canUndo(s), false)
    strictEqual(undo(s), false)
    strictEqual(choose(s, 0), 'ignored')
    deepStrictEqual(s, final)
    const fresh = createSession()
    deepStrictEqual(current(fresh), s.history[0])
    strictEqual(fresh.selected, null)
  }
})

test('连续 100 步后逐步悔棋，位置与身份全部唯一，最终恢复开局', () => {
  const s = createSession()
  // 用不同的合法局面避免三次重复。第 100 手吃子，避免自动限着和棋。
  const steps = quietLine(99)
  const last = steps.at(-1)!
  const capture = legalMoves(last).find(m => last.pieces.some(p => p.at === m.to))
  if (!capture) throw Error('测试局面缺少合法吃子')
  const moves = [...steps.slice(1).map(p => p.last!), capture]
  for (let i = 0; i < 100; i++) {
    const {from, to} = moves[i]!
    strictEqual(choose(s, from), 'selected')
    strictEqual(choose(s, to), 'moved')
    const { pieces } = current(s)
    strictEqual(new Set(pieces.map(p => p.id)).size, i === 99 ? 31 : 32)
    strictEqual(new Set(pieces.map(p => p.at)).size, i === 99 ? 31 : 32)
    strictEqual(pieces.every(p => isPosition(p.at)), true)
    deepStrictEqual(current(s).last, { from, to })
  }
  strictEqual(s.history.length, 101)
  for (let i = 100; i > 0; i--) {
    undo(s)
    strictEqual(s.history.length, i)
    strictEqual(current(s).turn, i % 2 === 1 ? 'red' : 'black')
  }
  deepStrictEqual(s, createSession())
})
