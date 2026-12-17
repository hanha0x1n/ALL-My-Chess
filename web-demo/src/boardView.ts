// 显示方向、支招权限和威胁提示。下方为己方，翻转只改变显示映射。
import { finished, legalMoves, move, type Game, type Side } from './game.ts'
import { POINT_COUNT } from './coordinates.ts'
import { attackers, opposite, captureInfo, simulate } from './rules/movement.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 威胁灯关注现局。逐一检验真实吃法，只要能合法回吃，就不因多子围攻而亮灯。
function exposed(g: Game, at: number, side: Side) {
  return attackers(g.pieces, at, opposite(side)).some(piece => {
    const info = captureInfo(g.pieces, piece.at, at)
    return info !== undefined && info.replies.length === 0
  })
}

// 落点关注下一步。移除被吃子、腾空起点后再试对方的直接吃法。
// 红色也允许走，可能是主动兑子或弃子。非法点不进入映射。
export type MoveHints = ReadonlyMap<number, 'safe' | 'risky'>
export function moveHints(game: Game, from: number): MoveHints {
  const hints = new Map<number, 'safe' | 'risky'>()
  for (const { to } of legalMoves(game, from)) {
    const after = move(game, from, to)!
    const risky = !finished(after) && attackers(after.pieces, to, after.turn)
      .some(piece => simulate(after, piece.at, to))
    hints.set(to, risky ? 'risky' : 'safe')
  }
  return hints
}

// 被将时只检查上一手直接将军的子。被将的将帅由 ChessBoard 独立警示。
export function threats(g: Game, mine: Side) {
  const lights = new Map<number,'danger'|'opportunity'>()
  if (finished(g)) return lights
  let targets = g.pieces
  if (g.checked) {
    const king = g.pieces.find(p=>p.side===g.turn && p.kind==='general')
    if (!king || !g.last) return lights
    targets = attackers(g.pieces,king.at,opposite(g.turn)).filter(p=>p.at===g.last!.to)
  }
  for (const p of targets) {
    if (p.kind !== 'general' && exposed(g,p.at,p.side)) {
      lights.set(p.at, p.side===mine ? 'danger' : 'opportunity')
    }
  }
  return lights
}
