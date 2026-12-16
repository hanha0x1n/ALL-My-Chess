// 处理普通棋局的自由走子、吃子、换手和吃将帅结算。开局数据在 pieces.ts。
// 完整走法与将死判定留到规则阶段。这里不操作界面和音效。
import { isPosition } from './coordinates.ts'
import type { Piece, Side } from './pieces.ts'

// 保留原来的导入入口，已有组件和测试无需跟着文件拆分而调整。
export { position } from './coordinates.ts'
export { opening, type Piece, type Side } from './pieces.ts'
export const labels = { red: '红方', black: '黑方' }

// 一份局面包含存活棋子、行棋方和可选的上一步、胜方。整局历史由 session.ts 管理。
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
    winner: taken?.kind === 'general' ? game.turn : undefined,
  }
}
