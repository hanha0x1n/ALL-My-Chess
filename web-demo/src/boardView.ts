// 显示方向、支招权限和威胁提示。下方为己方，翻转只改变显示映射。
import { finished, legalMoves, move, type Game, type Side } from './game.ts'
import { POINT_COUNT } from './coordinates.ts'
import { attackers, opposite, captureInfo } from './rules/movement.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 威胁灯关注现局。逐一检验真实吃法，只要能合法回吃，就不因多子围攻而亮灯。
function exposed(g: Game, at: number, side: Side, ignoreRoot = false) {
  return attackers(g.pieces, at, opposite(side)).some(piece => {
    const info = captureInfo(g.pieces, piece.at, at)
    return info !== undefined && (ignoreRoot || info.replies.length === 0)
  })
}

// 先试走，再用威胁灯的同一判据检查落子。对方吃后本方能合法回吃，就有根。
// 红色也允许走，可能是主动兑子或弃子。非法点不进入映射。
export type MoveHints = ReadonlyMap<number, 'safe' | 'risky'>
export function moveHints(game: Game, from: number): MoveHints {
  const hints = new Map<number, 'safe' | 'risky'>()
  for (const { to } of legalMoves(game, from)) {
    const after = move(game, from, to)!
    const risky = !finished(after) && exposed(after, to, game.turn)
    hints.set(to, risky ? 'risky' : 'safe')
  }
  return hints
}

// 将帅警示优先，被将时只额外检查上一步直接将军的子。
// 俥和車只要能被合法吃到就亮灯。此例外不改变落点颜色或长捉判定。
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
    if (p.kind !== 'general' && exposed(g,p.at,p.side,p.kind === 'rook')) {
      lights.set(p.at, p.side===mine ? 'danger' : 'opportunity')
    }
  }
  return lights
}
