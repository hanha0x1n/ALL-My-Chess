// 定义普通棋局的数据，生成开局并处理自由走子、吃子、换手和吃将帅结算。
// 完整走法与将死判定留到规则阶段。这里不操作界面和音效。
import { isPosition, position, ROWS } from './coordinates.ts'

// 兼容原来的测试和引擎实验入口。
export { position }

export type Side = 'red' | 'black'
// id 用于跟踪同一枚棋子，at 是它当前所在的交叉点编号。
export interface Piece {
  id: number
  side: Side
  name: string
  at: number
}
export const labels = { red: '红方', black: '黑方' }

// 先摆黑方，再把行号上下镜像摆出红方。每次开局都创建新棋子。
export function opening(): Piece[] {
  const pieces: Piece[] = []
  for (const side of ['black', 'red'] as const) {
    const red = side === 'red'
    const put = (row: number, col: number, name: string) => {
      pieces.push({ id: pieces.length, side, name, at: position(red ? ROWS - 1 - row : row, col) })
    }
    Array.from(red ? '車馬相仕帅仕相馬車' : '車馬象士将士象馬車')
      .forEach((name, col) => put(0, col, name))
    for (const col of [1, 7]) put(2, col, red ? '炮' : '砲')
    for (const col of [0, 2, 4, 6, 8]) put(3, col, red ? '兵' : '卒')
  }
  return pieces
}

// 一份局面包含存活棋子、行棋方和可选的上一步、胜方。整局历史由 App.vue 保存。
export interface Game {
  pieces: Piece[]
  turn: Side
  last?: { from: number; to: number }
  winner?: Side
}

// 排除终局、越界、走错方和吃己方。无效操作返回 undefined，界面不追加历史。
export function move(game: Game, from: number, to: number): Game | undefined {
  if (game.winner || !isPosition(from) || !isPosition(to)) return
  const active = game.pieces.find(piece => piece.at === from)
  const taken = game.pieces.find(piece => piece.at === to)
  if (active?.side !== game.turn || taken?.side === game.turn) return
  // 从新局面移除被吃的棋子，只复制移动的棋子，保持上一份局面可供悔棋。
  return {
    pieces: game.pieces.filter(piece => piece !== taken)
      .map(piece => piece === active ? { ...piece, at: to } : piece),
    turn: game.turn === 'red' ? 'black' : 'red',
    last: { from, to },
    winner: taken && ['将', '帅'].includes(taken.name) ? game.turn : undefined,
  }
}
