// 规则测试共用局面。按棋子 id 和交叉点编号摆棋，红黑两条重炮杀均从开局合法走出。
import { legalMoves, move, opening, start, type Game, type Side } from '../src/game.ts'
import { positionKey } from '../src/rules/adjudication.ts'

export const redMate = [64,67, 27,36, 67,31, 35,44, 70,52, 29,38, 52,49]
export const blackMate = [54,45, 19,22, 62,53, 22,58, 56,47, 25,43, 60,51, 43,40]

export function setup(at: Record<number, number>, turn: Side = 'red'): Game {
  const map: Record<number,number> = { 4:4, 20:84, ...at }
  const pieces = opening().filter(p => p.id in map).map(p => ({ ...p, at:map[p.id]! }))
  if (new Set(pieces.map(p => p.at)).size !== pieces.length) throw Error('测试棋子重叠')
  return { pieces, turn }
}

// 固定种子构造不吃、不将且不重复的序列，隔离限着与循环两种终局原因。
export function quietLine(n: number) {
  const frames = [start()]
  const seen = new Set([positionKey(frames[0]!)])
  let seed = 23
  while (frames.length <= n) {
    const game = frames.at(-1)!
    const steps = legalMoves(game)
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    let next: Game | undefined
    for (let i = 0; i < steps.length; i++) {
      const m = steps[(seed + i) % steps.length]!
      const g = move(game, m.from, m.to)!
      if (g.capturedId !== undefined || g.checked || seen.has(positionKey(g))) continue
      if (frames.length === 99 && !legalMoves(g).some(s => g.pieces.some(p => p.at === s.to))) continue
      next = g
      break
    }
    if (!next) throw Error('无法构造第 ' + frames.length + ' 手')
    frames.push(next)
    seen.add(positionKey(next))
  }
  return frames
}
