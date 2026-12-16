// 检查交叉点编号、反向换算、边界和一次实际走子。
// 先用已知答案定位错误，再遍历整盘排除漏点或重复。
import { deepStrictEqual, strictEqual, throws } from 'node:assert'
import { test } from 'node:test'
import { coordinates, isPosition, POINT_COUNT } from '../src/coordinates.ts'
import { move, opening, position, type Game } from '../src/game.ts'

// 行列从 0 开始，左上角是 0。先用几个能在棋盘上直接数出的位置检查。
test('第一行从 0 到 8', () => {
  strictEqual(position(0, 0), 0)
  strictEqual(position(0, 8), 8)
})

test('换行后，第二行第一个交叉点是 9', () => {
  strictEqual(position(1, 0), 9)
})

test('开局时左侧红炮所在的坐标 (7, 1) 对应 64', () => {
  strictEqual(position(7, 1), 64)
})

test('从左到右逐行数，90 个交叉点应依次得到 0 到 89', () => {
  // 每经过一个点只加 1，避免在测试里重复实现待检查的乘法公式。
  let expected = 0
  for (let row = 0; row < 10; row++) {
    for (let column = 0; column < 9; column++) {
      strictEqual(position(row, column), expected, `坐标 (${row}, ${column}) 编号不符`)
      expected++
    }
  }
})

// 从这里开始同时验证反向换算和非法输入。
test('90 个编号唯一，均可还原出原来的行和列', () => {
  strictEqual(POINT_COUNT, 90)
  const seen = new Set<number>()
  for (let row = 0; row < 10; row++) {
    for (let column = 0; column < 9; column++) {
      const at = position(row, column)
      seen.add(at)
      deepStrictEqual(coordinates(at), { row, column })
    }
  }
  strictEqual(seen.size, 90)
})

test('四角和换行处的坐标符合黑上红下的约定', () => {
  deepStrictEqual(coordinates(0), { row: 0, column: 0 })
  deepStrictEqual(coordinates(8), { row: 0, column: 8 })
  deepStrictEqual(coordinates(9), { row: 1, column: 0 })
  deepStrictEqual(coordinates(81), { row: 9, column: 0 })
  deepStrictEqual(coordinates(89), { row: 9, column: 8 })
})

test('越界行列不能折回相邻行，编号也必须是有效整数', () => {
  for (const n of [-1, 0.5, NaN, Infinity]) {
    throws(() => position(n, 1), RangeError)
    throws(() => position(1, n), RangeError)
  }
  throws(() => position(0, 9), RangeError)
  throws(() => position(10, 0), RangeError)
  for (const at of [-1, 90, 2.5, NaN, Infinity]) {
    strictEqual(isPosition(at), false)
    throws(() => coordinates(at), RangeError)
  }
})

test('炮八平五从 64 到 67，行号不变，下一手轮到黑方', () => {
  const start: Game = { pieces: opening(), turn: 'red' }
  const next = move(start, position(7, 1), position(7, 4))
  deepStrictEqual(next?.last, { from: 64, to: 67 })
  strictEqual(next?.turn, 'black')
  strictEqual(next?.pieces.find(p => p.at === 67)?.name, '炮')
  strictEqual(next?.pieces.some(p => p.at === 64), false)
  strictEqual(start.pieces.find(p => p.at === 64)?.name, '炮')
  strictEqual(move(start, 64, 90), undefined)
  strictEqual(move(start, -1, 67), undefined)
})
