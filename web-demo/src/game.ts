// 普通棋规入口，输入局面和一步棋，输出新局面及判定。试走不会改动旧局面。
// 吃子、将军、无着与循环的判定放在数据层，网页、Android 和命令行共用。
import { opening, type Side } from './pieces.ts'
import { candidates, inCheck, simulate, type Position, type Step } from './rules/movement.ts'
import { adjudicate, newChases, positionKey, type End as RuleEnd, type TurnRecord } from './rules/adjudication.ts'

export { position } from './coordinates.ts'
export { opening, type Piece, type Side } from './pieces.ts'
export const labels = { red: '红方', black: '黑方' }
// 同机对局可以在棋盘判胜之外结束，沿用同一个终局锁定条件。
export type End = RuleEnd | 'goal' | 'resign' | 'agreement' | 'step-time' | 'game-time'
export const endings: Record<End, string> = {
  goal:'达成目标', resign:'认输', agreement:'双方同意和棋', 'step-time':'步时耗尽', 'game-time':'局时耗尽',
  checkmate: '将死', stalemate: '困毙', 'long-chase': '单方长捉',
  repetition: '循环和棋', 'no-capture': '自然限着', material: '双方无进攻子力',
}

export interface Game extends Position {
  last?: Step
  capturedId?: number
  checked?: boolean
  // 第三次同形可能轮到防守方。记录责任方，不能把应将误拦下来。
  mustVary?: Side
  end?: End
  winner?: Side
  // 从最近一次吃子之后开始记。完整棋谱另由 session.ts 保管。
  trail?: TurnRecord[]
}

export function start(): Game { return { pieces: opening(), turn: 'red' } }
export const finished = (game: Game) => !!(game.end || game.winner)
export function legalMoves(game: Game, from?: number): Step[] {
  if (finished(game)) return []
  const moves = [...candidates(game, from)]
  if (game.mustVary !== game.turn) return moves
  return moves.filter(step => !forbiddenCheck(game, step.from, step.to))
}

// 只在责任方变招这一步禁将，换棋子、换方向或闪将都不能绕过。
export function forbiddenCheck(game: Game, from: number, to: number) {
  if (game.mustVary !== game.turn) return false
  const next = simulate(game, from, to)
  return !!next && inCheck(next.pieces, next.turn)
}

// 先判断有无合法应手。受将无解为将死，未受将无着为困毙，均判无着方负。
export function evaluate(pos: Position, trail: TurnRecord[] = []): Pick<Game, 'end' | 'winner' | 'mustVary'> & { checked: boolean } {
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
  if (game.mustVary === game.turn && check) return
  const trail = captured ? [] : [...(game.trail ?? []), {
    before: positionKey(game), side: game.turn, check, chased: check ? [] : newChases(game, after),
  }]
  const next: Game = { ...after, last: { from, to }, capturedId: captured?.id, trail, ...evaluate(after, trail) }
  // 若由将军手形成第三次同形，允许对方先解将。即使应将变线，责任方仍需停将一手。
  if (!finished(next) && game.mustVary === after.turn) next.mustVary = after.turn
  return next
}
