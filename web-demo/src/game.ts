export type Side = 'red' | 'black'
export interface Piece {
  id: number
  side: Side
  name: string
  at: number
}
export const labels = { red: '红方', black: '黑方' }

// 黑方在上。按行编号，从左上角 0 到右下角 89。
export const position = (row: number, column: number) => row * 9 + column

export function opening(): Piece[] {
  const pieces: Piece[] = []
  for (const side of ['black', 'red'] as const) {
    const red = side === 'red'
    const put = (row: number, col: number, name: string) => {
      pieces.push({ id: pieces.length, side, name, at: position(red ? 9 - row : row, col) })
    }
    Array.from(red ? '車馬相仕帅仕相馬車' : '車馬象士将士象馬車')
      .forEach((name, col) => put(0, col, name))
    for (const col of [1, 7]) put(2, col, red ? '炮' : '砲')
    for (const col of [0, 2, 4, 6, 8]) put(3, col, red ? '兵' : '卒')
  }
  return pieces
}

export interface Game {
  pieces: Piece[]
  turn: Side
  last?: { from: number; to: number }
  winner?: Side
}

// v0.7 只验证点选、移动、吃子和视频。正式走法与将死判定留给规则引擎。
export function move(game: Game, from: number, to: number): Game | undefined {
  const active = game.pieces.find(piece => piece.at === from)
  const taken = game.pieces.find(piece => piece.at === to)
  if (game.winner || active?.side !== game.turn || taken?.side === game.turn ||
      !Number.isInteger(to) || to < 0 || to >= 90) return
  return {
    pieces: game.pieces.filter(piece => piece !== taken)
      .map(piece => piece === active ? { ...piece, at: to } : piece),
    turn: game.turn === 'red' ? 'black' : 'red',
    last: { from, to },
    winner: taken && ['将', '帅'].includes(taken.name) ? game.turn : undefined,
  }
}
