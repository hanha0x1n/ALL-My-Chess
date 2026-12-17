// 显示方向、支招权限和威胁提示。下方为己方，翻转只改变显示映射。
import { finished, type Game, type Side } from './game.ts'
import { POINT_COUNT } from './coordinates.ts'
import { attackers, opposite, simulate } from './rules/movement.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 检查双方各自假如现在走棋能否真的吃到该子。被牵制或自陷被将的攻击不亮灯。
// 将帅由将军提示单独标识。可被回吃的有根子依然是可以吃的目标。
export function threats(g: Game, mine: Side) {
  const lights = new Map<number,'danger'|'opportunity'>()
  if (finished(g)) return lights
  for (const p of g.pieces) {
    if (p.kind === 'general') continue
    const turn = opposite(p.side)
    if (attackers(g.pieces, p.at, turn).some(q => simulate({ pieces:g.pieces, turn },q.at,p.at))) {
      lights.set(p.at, p.side === mine ? 'danger' : 'opportunity')
    }
  }
  return lights
}
