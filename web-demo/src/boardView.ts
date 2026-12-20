// 显示方向、支招权限和威胁提示。下方为己方，翻转时由上层切换执方，此处只做显示映射。
import { finished, legalMoves, move, type Game, type Side } from './game.ts'
import { POINT_COUNT } from './coordinates.ts'
import {opposite} from './rules/movement.ts'
import {exposed,tacticalBoard} from './tacticalBoard.ts'
import {goalOutcome} from './variantGoals.ts'
import {actions,previewAction,type Op,type Variant} from './variant.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 先试走，再看对方能否直接得子或用低级子换高级子。
// 红色也允许走，可能是主动兑子或弃子。非法点不进入映射。
export type MoveHints = ReadonlyMap<number, 'safe' | 'risky'>
export function moveHints(game: Game, from: number): MoveHints {
  const hints = new Map<number, 'safe' | 'risky'>()
  for (const { to } of legalMoves(game, from)) {
    const after = move(game, from, to)!
    const risky = !finished(after) && exposed(after, after.pieces.find(p => p.at === to)!)
    hints.set(to, risky ? 'risky' : 'safe')
  }
  return hints
}

// 将帅警示优先，被将时只额外检查上一步直接将军的子。
// 威胁灯和落点共用换子判断，不参与长捉裁决。
export function threats(g: Game, mine: Side) {
  const lights = new Map<number,'danger'|'opportunity'>()
  if (finished(g)) return lights
  let targets = g.pieces
  if (g.checked) {
    const king = g.pieces.find(p=>p.side===g.turn && p.kind==='general')
    if (!king || !g.last) return lights
    targets = tacticalBoard(g).attackers(g.pieces,king.at,opposite(g.turn)).filter(p=>p.at===g.last!.to)
  }
  for (const p of targets) {
    if (exposed(g, p)) {
      lights.set(p.at, p.side===mine ? 'danger' : 'opportunity')
    }
  }
  return lights
}

export function variantHints(g:Variant,op:Op,from:number){
  const map=new Map<number,'safe'|'risky'>()
  for(const a of actions(g,op,from)){
    const n=previewAction(g,a)
    if(!n)continue
    const outcome=goalOutcome(n)
    const stationary=n.fx.some(e=>e.kind==='mortar'||e.kind==='block'&&e.from!==undefined)
    const target=n.pieces.find(p=>p.at===(stationary?a.from:a.to))
    const risk=outcome?!!outcome.winner&&outcome.winner!==g.turn:
      !target||target.side===g.turn&&exposed(n,target)
    map.set(a.to,risk?'risky':'safe')
  }
  return map
}
