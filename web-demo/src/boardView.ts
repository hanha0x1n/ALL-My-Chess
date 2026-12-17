// 显示方向、支招权限和威胁提示。下方为己方，翻转只改变显示映射。
import { finished, type Game, type Side } from './game.ts'
import { POINT_COUNT } from './coordinates.ts'
import { attackers, opposite, captureInfo } from './rules/movement.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 检查双方各自假如现在走棋能否真的吃到该子。被牵制或自陷被将的攻击不亮灯。
// 对每种合法吃法，等进攻子离开原位后再数可以合法回吃的根。
// 同一枚保护子即使能应对多种吃法也只计一次。这是局部提示，不估算兑子得失。
function exposed(g: Game, at: number, side: Side) {
  const roots = new Set<number>()
  let attacks = 0
  for (const piece of attackers(g.pieces, at, opposite(side))) {
    const info = captureInfo(g.pieces,piece.at,at)
    if (!info) continue
    if (!info.replies.length) return true
    attacks++
    for (const defender of info.replies) roots.add(defender.id)
  }
  return attacks > roots.size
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
