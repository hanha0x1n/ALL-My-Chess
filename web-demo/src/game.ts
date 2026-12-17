// 普通棋规入口，输入局面和一步棋，输出新局面及判定。试走不会改动旧局面。
// 吃子、将军、无着与循环的判定放在数据层，网页、Android 和命令行共用。
import { opening, type Side } from './pieces.ts'
import { candidates, inCheck, simulate, type Position, type Step } from './rules/movement.ts'
import { adjudicate, newChases, positionKey, type End as RuleEnd, type TurnRecord } from './rules/adjudication.ts'

export { position } from './coordinates.ts'
export { opening, type Piece, type Side } from './pieces.ts'
export const labels = { red: '红方', black: '黑方' }
// 同机对局可以在棋盘判胜之外结束，沿用同一个终局锁定条件。
export type End = RuleEnd | 'resign' | 'agreement' | 'step-time' | 'game-time'
export const endings: Record<End, string> = {
  resign:'认输', agreement:'双方同意和棋', 'step-time':'步时耗尽', 'game-time':'局时耗尽',
  checkmate: '将死', stalemate: '困毙', 'long-check': '单方长将', 'long-chase': '单方长捉',
  repetition: '循环和棋', 'no-capture': '自然限着', material: '双方无进攻子力',
}

export interface Game extends Position {
  last?: Step
  capturedId?: number
  checked?: boolean
  end?: End
  winner?: Side
  // 从最近一次吃子之后开始记。完整棋谱另由 session.ts 保管。
  trail?: TurnRecord[]
}

export function start(): Game { return { pieces: opening(), turn: 'red' } }
export const finished = (game: Game) => !!(game.end || game.winner)
export function legalMoves(game: Game, from?: number): Step[] {
  return finished(game) ? [] : [...candidates(game, from)]
}

// 先判断有无合法应手。受将无解为将死，未受将无着为困毙，均判无着方负。
export function evaluate(pos: Position, trail: TurnRecord[] = []) {
  const checked = inCheck(pos.pieces, pos.turn)
  if (candidates(pos).next().done) {
    const end: End = checked ? 'checkmate' : 'stalemate'
    const winner: Side = pos.turn === 'red' ? 'black' : 'red'
    return { checked, end, winner }
  }
  return { checked, ...adjudicate(pos, trail) }
}

export function move(game: Game, from: number, to: number): Game | undefined {
  if (finished(game)) return
  const after = simulate(game, from, to)
  if (!after) return
  const captured = game.pieces.find(p => p.at === to)
  const check = inCheck(after.pieces, after.turn)
  const trail = captured ? [] : [...(game.trail ?? []), {
    before: positionKey(game), side: game.turn, check, chased: check ? [] : newChases(game, after),
  }]
  return { ...after, last: { from, to }, capturedId: captured?.id, trail, ...evaluate(after, trail) }
}
