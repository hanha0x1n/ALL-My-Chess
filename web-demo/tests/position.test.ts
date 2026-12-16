import { strictEqual } from 'node:assert'
import { test } from 'node:test'
import { position } from '../src/game.ts'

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
