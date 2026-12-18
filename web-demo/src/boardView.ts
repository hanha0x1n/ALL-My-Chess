// 显示方向、支招权限和威胁提示。下方为己方，翻转时由上层切换执方，此处只做显示映射。
import { finished, legalMoves, move, type Game, type Side } from './game.ts'
import { tradesUp, type Piece } from './pieces.ts'
import { POINT_COUNT } from './coordinates.ts'
import {opposite} from './rules/movement.ts'
import {tacticalBoard} from './tacticalBoard.ts'
import {actions,previewAction,type Op,type Variant} from './variant.ts'

export const orient = (at: number, flipped = false) => flipped ? POINT_COUNT - 1 - at : at
export const canSuggest = (g: Game, mine: Side) => !finished(g) && g.turn === mine

// 威胁灯关注现局。逐一检验真实吃法，若传入灯光目标，还要考虑双方子力等级。
function exposed(g: Game, at: number, side: Side, lightTarget?: Piece) {
  const {attackers,captureInfo}=tacticalBoard(g)
  return attackers(g.pieces, at, opposite(side)).some(piece => {
    const info = captureInfo(g.pieces, piece.at, at)
    if (!info) return false
    if (!info.replies.length) return true
    return lightTarget && (lightTarget.kind === 'rook' || lightTarget.extra==='rook' || tradesUp(piece,lightTarget))
  })
}

// 先试走，落点提示仍然只看有无真根。对方吃后本方能合法回吃，就有根。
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
// 俥和車被攻、其余子被低级子攻击时，即使有根也亮灯。此例外不改变落点颜色或长捉判定。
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
    if (p.kind !== 'general' && exposed(g,p.at,p.side,p)) {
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
    const goal=g.rules.goal
    const won=goal!=='normal'&&n.stats[g.turn].score>=(goal==='three'?3:1)
    const target=n.pieces.find(p=>p.at===a.to)!
    map.set(a.to,!won&&target.kind!=='general'&&exposed(n,target.at,target.side)?'risky':'safe')
  }
  return map
}
