// 计算空棋盘的线段、河心和兵炮位标记，结果交给 BoardGrid.vue 绘制。
// 这里定义的是图形位置。将帅能否走出九宫要由走法规则判断。
import { COLUMNS, ROWS } from './coordinates.ts'

// 棋盘交叉点之间相隔 100 个绘图单位。SVG 负责按屏幕大小缩放。
export const STEP = 100
const lastColumn = COLUMNS - 1
const lastRow = ROWS - 1
const northBank = ROWS / 2 - 1
const southBank = northBank + 1
const middle = lastColumn / 2

// 四周留半格，使左上角 (0, 0) 正好对准第一个点击区的中心。
export const viewBox = [-STEP / 2, -STEP / 2, COLUMNS * STEP, ROWS * STEP].join(' ')
export const gridWidth = lastColumn * STEP
export const gridHeight = lastRow * STEP
export const riverY = (northBank + southBank) * STEP / 2

function line(col1: number, row1: number, col2: number, row2: number) {
  return { x1: col1 * STEP, y1: row1 * STEP, x2: col2 * STEP, y2: row2 * STEP }
}

// 横线贯穿左右边线，纵线则需要区分边线和内线。
export const horizontal = Array.from({ length: ROWS }, (_, row) =>
  line(0, row, lastColumn, row))

// 两条边线贯通，七条内线在河界处断开。
export const vertical = Array.from({ length: COLUMNS }, (_, col) =>
  col === 0 || col === lastColumn
    ? [line(col, 0, col, lastRow)]
    : [line(col, 0, col, northBank), line(col, southBank, col, lastRow)]
).flat()

// 上下九宫各占 3 行 3 列交叉点，对角线经过正中心。
export const diagonals = [0, lastRow - 2].flatMap(top => [
  line(middle - 1, top, middle + 1, top + 2),
  line(middle + 1, top, middle - 1, top + 2),
])

// 兵、卒、炮位标记。边线上的标记只画朝向棋盘内部的两个角。
function mark(row: number, col: number) {
  const angles = col === 0 ? [0, 270] : col === lastColumn ? [90, 180] : [0, 90, 180, 270]
  return { x: col * STEP, y: row * STEP, angles }
}

export const marks = [2, lastRow - 2].flatMap(row => [1, 7].map(col => mark(row, col)))
  .concat([3, lastRow - 3].flatMap(row => [0, 2, 4, 6, 8].map(col => mark(row, col))))
