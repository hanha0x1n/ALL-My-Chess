// v1.6 和 v1.7 的操作测试。直接模拟交叉点编号，不依赖 Vue 或浏览器。
// 重点检查选子不计步、历史可恢复、终局锁定及多轮操作的一致性。
import { test } from 'node:test'
import { deepStrictEqual, strictEqual } from 'node:assert'
import { canUndo, choose, createSession, current, undo } from '../src/session.ts'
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
  strictEqual(choose(s, 67), 'moved')
  strictEqual(current(s).pieces.length, 31)
  strictEqual(current(s).pieces.find(p => p.at === 67)?.id, 0)
  strictEqual(current(s).pieces.some(p => p.id === 25), false)
  deepStrictEqual(current(s).last, { from: 0, to: 67 })
  strictEqual(current(s).turn, 'red')
  choose(s, 70)
  strictEqual(undo(s), true)
  strictEqual(s.selected, null)
  deepStrictEqual(current(s), before)
  undo(s)
  deepStrictEqual(s, createSession())
})

test('吃将或吃帅锁盘，悔棋和继续走子都无效，重开得到独立新局', () => {
  for (const sequence of [[64, 4], [64, 67, 19, 85]]) {
    const s = createSession()
    for (const at of sequence) choose(s, at)
    strictEqual(current(s).winner, sequence.length === 2 ? 'red' : 'black')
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
  const steps = [[64, 67], [19, 22], [67, 64], [22, 19]] as const
  for (let i = 0; i < 100; i++) {
    const [from, to] = steps[i % steps.length]!
    strictEqual(choose(s, from), 'selected')
    strictEqual(choose(s, to), 'moved')
    const { pieces } = current(s)
    strictEqual(new Set(pieces.map(p => p.id)).size, 32)
    strictEqual(new Set(pieces.map(p => p.at)).size, 32)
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
