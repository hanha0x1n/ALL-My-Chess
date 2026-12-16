// 用线段端点检查横纵线、河界、九宫和兵炮位。
// 这里验证绘图数据，手机上的显示效果另用浏览器和真机检查。
import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { diagonals, horizontal, marks, riverY, STEP, vertical, viewBox } from '../src/boardGeometry.ts'

test('绘图区四周各留半格，十条横线从最左列连到最右列', () => {
  strictEqual(STEP, 100)
  strictEqual(viewBox, '-50 -50 900 1000')
  strictEqual(horizontal.length, 10)
  horizontal.forEach((line, i) => {
    deepStrictEqual(line, { x1: 0, y1: i * 100, x2: 800, y2: i * 100 })
  })
})

test('九条纵线中只有两条边线跨河，河心在第 4、5 行之间', () => {
  strictEqual(riverY, 450)
  strictEqual(vertical.length, 16)
  for (let x = 0; x <= 800; x += 100) {
    const spans = vertical.filter(v => v.x1 === x && v.x2 === x).map(v => [v.y1, v.y2])
    deepStrictEqual(spans, x === 0 || x === 800 ? [[0, 900]] : [[0, 400], [500, 900]])
  }
})

test('两个九宫各有两条对角线，中心分别在第 1 行和第 8 行的第 4 列（从 0 开始）', () => {
  deepStrictEqual(diagonals.map(d => [d.x1, d.y1, d.x2, d.y2]), [
    [300, 0, 500, 200], [500, 0, 300, 200],
    [300, 700, 500, 900], [500, 700, 300, 900],
  ])
})

test('14 个兵炮位与开局位置对应，左右边线不画外侧角', () => {
  const ids = marks.map(m => m.y / 100 * 9 + m.x / 100).sort((a, b) => a - b)
  deepStrictEqual(ids, [19, 25, 27, 29, 31, 33, 35, 54, 56, 58, 60, 62, 64, 70])
  for (const { x, angles } of marks) {
    if (x === 0) deepStrictEqual(angles, [0, 270])
    else if (x === 800) deepStrictEqual(angles, [90, 180])
    else deepStrictEqual(angles, [0, 90, 180, 270])
  }
})
