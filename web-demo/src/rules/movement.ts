// 普通棋规的走法与将帅安全。只读棋子数据，不依赖页面、历史或计时。
// 几何攻击用于判断将军；真正落子还需要试走，防止将帅照面或漏将。
import { COLUMNS, POINT_COUNT, isPosition } from '../coordinates.ts'
import type { Piece, Side } from '../pieces.ts'

export type Position = { pieces: Piece[]; turn: Side }
export type Step = { from: number; to: number }
type Board = (Piece | undefined)[]
export function opposite(side: Side): Side { return side === 'red' ? 'black' : 'red' }
const row = (at: number) => Math.floor(at / COLUMNS)
const col = (at: number) => at % COLUMNS
export const crossedRiver = (p: Piece) => p.side === 'red' ? row(p.at) < 5 : row(p.at) >= 5
const palace = (side: Side, to: number) => col(to) >= 3 && col(to) <= 5 &&
  (side === 'red' ? row(to) >= 7 : row(to) <= 2)

function index(pieces: Piece[]): Board {
  const board: Board = Array(POINT_COUNT).fill(undefined)
  for (const p of pieces) board[p.at] = p
  return board
}

// 只对不重合的同行、同列两点计数，不含两端。横向步长 1，纵向步长 9。
function between(board: Board, from: number, to: number) {
  const delta = Math.sign(to - from) * (row(from) === row(to) ? 1 : COLUMNS)
  let count = 0
  for (let n = from + delta; n !== to; n += delta) if (board[n]) count++
  return count
}

// 几何可达不考虑阵营。空点和有子的点对炮有不同意义。
export function reaches(board: Board, p: Piece, to: number, attack = false): boolean {
  const from = p.at
  if (from === to || !isPosition(from)) return false
  const x = col(to) - col(from), y = row(to) - row(from)
  const dx = Math.abs(x), dy = Math.abs(y)
  switch (p.kind) {
    case 'rook':
    case 'cannon':
      if (x && y) return false
      return between(board, from, to) === (p.kind === 'cannon' && (attack || board[to]) ? 1 : 0)
    case 'horse': {
      if (dx * dy !== 2) return false
      const leg = dx === 2 ? Math.sign(x) : Math.sign(y) * COLUMNS
      return !board[from + leg]
    }
    case 'elephant':
      return dx === 2 && dy === 2 && (p.side === 'red' ? row(to) >= 5 : row(to) <= 4)
        && !board[(from + to) / 2]
    case 'advisor':
      return dx === 1 && dy === 1 && palace(p.side, to)
    case 'general':
      // 照面只用于安全检测，不提供跨河吃将的实际着法。
      if (!x && board[to]?.kind === 'general' && board[to]?.side !== p.side)
        return between(board, from, to) === 0
      return dx + dy === 1 && palace(p.side, to)
    case 'pawn':
      return (!x && y === (p.side === 'red' ? -1 : 1)) || (!y && dx === 1 && crossedRiver(p))
  }
}

// 攻击关系包含受牵制的棋子。保护关系则要等对方吃子后，再检验能否合法回吃。
export function attackers(pieces: Piece[], to: number, side: Side): Piece[] {
  if (!isPosition(to)) return []
  const board = index(pieces)
  return pieces.filter(p => p.side === side && reaches(board, p, to, true))
}

function unsafe(board: Board, side: Side): boolean {
  const king = board.find(p => p?.side === side && p.kind === 'general')
  if (!king) return true
  return board.some(p => !!p && p.side !== side && reaches(board, p, king.at))
}

export function inCheck(pieces: Piece[], side: Side) {
  return unsafe(index(pieces), side)
}

// 在临时索引中试走。无论是否通过，都还原起点、目标和被吃棋子，不改输入对象。
function safeMove(board: Board, p: Piece, to: number): boolean {
  const target = board[to]
  if (target?.side === p.side || target?.kind === 'general' || !reaches(board, p, to)) return false
  board[p.at] = undefined
  board[to] = { ...p, at: to }
  try {
    return !unsafe(board, p.side)
  } finally {
    board[p.at] = p
    board[to] = target
  }
}

export function* candidates(pos: Position, from?: number): Generator<Step> {
  const board = index(pos.pieces)
  for (const piece of pos.pieces) {
    if (piece.side !== pos.turn || (from !== undefined && piece.at !== from)) continue
    for (let to = 0; to < POINT_COUNT; to++) {
      if (safeMove(board, piece, to)) yield { from: piece.at, to }
    }
  }
}

// 只生成新局面，不计步、不记历史。用于试走、回吃判断和搜索树核对。
export function simulate(pos: Position, from: number, to: number): Position | undefined {
  if (!isPosition(from) || !isPosition(to)) return
  const board = index(pos.pieces)
  const p = board[from]
  if (p?.side !== pos.turn || !safeMove(board, p, to)) return
  return {
    pieces: pos.pieces.filter(q => q.at !== to).map(q => q === p ? { ...q, at: to } : q),
    turn: opposite(pos.turn),
  }
}

// 指定攻击方和被攻击方，区分不可吃、有真根、无根、表面有根却不能回吃。
export function captureInfo(pieces: Piece[], from: number, to: number) {
  const actor = pieces.find(p => p.at === from)
  if (!actor || !pieces.some(p => p.at === to)) return
  const after = simulate({ pieces, turn: actor.side }, from, to)
  if (!after) return
  const defenders = attackers(after.pieces, to, after.turn)
  const replies = defenders.filter(p => simulate(after, p.at, to))
  const root = replies.length ? 'protected' : defenders.length ? 'pinned' : 'unprotected'
  return { root, defenders, replies }
}
