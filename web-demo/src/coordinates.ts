// 棋盘固定按黑上红下编号。程序行、列均从 0 开始，向下、向右递增。
export const ROWS = 10
export const COLUMNS = 9
export const POINT_COUNT = ROWS * COLUMNS

export function isPosition(at: number): boolean {
  return Number.isInteger(at) && at >= 0 && at < POINT_COUNT
}

export function position(row: number, column: number): number {
  // 先分别检查行列，避免 (0, 9) 被误算成下一行的 (1, 0)。
  if (!Number.isInteger(row) || row < 0 || row >= ROWS ||
      !Number.isInteger(column) || column < 0 || column >= COLUMNS) {
    throw new RangeError(`棋盘行列越界或非整数 (${row}, ${column})`)
  }
  return row * COLUMNS + column
}

export function coordinates(at: number) {
  if (!isPosition(at)) throw new RangeError(`无效的交叉点编号 ${at}`)
  return { row: Math.floor(at / COLUMNS), column: at % COLUMNS }
}
