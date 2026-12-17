// 离线支招。用两手搜索比较每个候选着法和对手的最强回复，优先直接胜着。
// 只在独立 Worker 中运行。后续可把搜索器换成皮卡鱼，沿用同一份起终点协议。
import { finished, legalMoves, move, type Game, type Piece, type Side } from './game.ts'
import { captureInfo, candidates, crossedRiver, simulate, type Position, type Step } from './rules/movement.ts'
import { coordinates } from './coordinates.ts'

const value = { general:0, advisor:210, elephant:210, pawn:100, horse:420, cannon:450, rook:950 }
const win = 100000
function weight(p: Piece) {
  const { row, column } = coordinates(p.at)
  const center = 4 - Math.abs(column - 4)
  const forward = p.side === 'red' ? 9 - row : row
  const base = value[p.kind]
  switch (p.kind) {
    case 'pawn': return base + (crossedRiver(p) ? 85 + center*5 : 0) + forward*3
    case 'horse': return base + center*5 + Math.min(forward,5)*7
    case 'cannon': return base + center*4
    case 'rook': return base + Math.min(forward,5)*4
    default: return base
  }
}

function evaluate(pos: Position, side: Side) {
  return pos.pieces.reduce((sum,p) => sum + (p.side === side ? 1 : -1)*weight(p),0)
}

export function suggest(game: Game): Step | undefined {
  if (finished(game)) return
  let best: Step | undefined
  let score = -Infinity
  for (const step of legalMoves(game)) {
    const next = move(game,step.from,step.to)!
    if (next.winner === game.turn) return step
    let worst = next.end ? (next.winner ? -win : 0) : win
    if (!next.end) {
      for (const reply of next.mustVary === next.turn ? legalMoves(next) : candidates(next)) {
        const after = simulate(next,reply.from,reply.to)!
        // 对方若能一步将死或困毙，不能只看子力收益。
        let result = evaluate(after,game.turn)
        // 对手吃子后若能立即回吃，补算这一笔，避免开局轻率地用炮换马。
        if (next.pieces.some(p => p.at === reply.to)) {
          const exchange = captureInfo(next.pieces,reply.from,reply.to)
          if (exchange?.replies.length) result += weight(after.pieces.find(p => p.at === reply.to)!)
        }
        if (candidates(after).next().done) result = -win
        worst = Math.min(worst,result)
        if (worst <= score) break
      }
    }
    if (worst > score) {
      best = step
      score = worst
    }
  }
  return best
}
