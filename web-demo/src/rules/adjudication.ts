// 单机裁定。基本走法和棋例依据及自动裁定的取舍见 棋规与验收.md。
// 每次吃子清空无吃子序列。循环比较局面时忽略同类棋子身份，追捉则跟踪具体棋子。
import { attackers, captureInfo, crossedRiver, opposite, type Position } from './movement.ts'
import type { Piece, Side } from '../pieces.ts'

export type End = 'checkmate' | 'stalemate' | 'long-chase' | 'repetition' | 'no-capture' | 'material'
// 单方长将是一次变招要求，不产生胜负。双方同级循环与单方长捉仍按原规则处理。
export type Result = { end: End; winner?: Side; mustVary?: never }
  | { mustVary: Side; end?: never; winner?: never }
export interface TurnRecord {
  before: string
  side: Side
  check: boolean
  chased: number[]
}

export function positionKey(pos: Position): string {
  return pos.turn + '|' + pos.pieces.map(p => p.at + ':' + p.side + ':' + p.kind).sort().join('|')
}

// 用假想吃子后的合法回吃判根。将兵、同类互追和未过河兵卒按项目棋例豁免。
// 马炮捉车即使有根仍计捉。被钉住、无法合法吃子的攻击方不计。
function pursues(pieces: Piece[], p: Piece, target: Piece) {
  if (p.kind === 'general' || p.kind === 'pawn' || p.kind === target.kind ||
      target.kind === 'general' || (target.kind === 'pawn' && !crossedRiver(target))) return false
  const info = captureInfo(pieces, p.at, target.at)
  return !!info && (info.root !== 'protected' ||
    (target.kind === 'rook' && (p.kind === 'horse' || p.kind === 'cannon')))
}

// 只计算本步新增的有效捉子关系。挪开挡子形成的闪捉也可能由没走的子发出。
export function newChases(before: Position, after: Position): number[] {
  const result = new Set<number>()
  for (const target of after.pieces) {
    if (target.side === before.turn || target.kind === 'general') continue
    for (const p of attackers(after.pieces, target.at, before.turn)) {
      if (!pursues(after.pieces, p, target)) continue
      const old = before.pieces.find(q => q.id === p.id)!
      if (!pursues(before.pieces, old, target)) result.add(target.id)
    }
  }
  return [...result]
}

function severity(turns: TurnRecord[]) {
  if (!turns.length) return 0
  if (turns.every(t => t.check)) return 2
  if (turns.some(t => t.check)) return 0
  return turns[0]!.chased.some(id => turns.every(t => t.chased.includes(id))) ? 1 : 0
}

// 第三次出现相同局面且行棋方一致时，核对最近两个循环中双方的每一手。
export function repetition(records: TurnRecord[], key: string): Result | undefined {
  let seen = 0
  for (let i = records.length - 1; i >= 0; i--) {
    if (records[i]!.before !== key || ++seen < 2) continue
    const cycle = records.slice(i)
    const red = severity(cycle.filter(t => t.side === 'red'))
    const black = severity(cycle.filter(t => t.side === 'black'))
    if (red === black) return { end: 'repetition' }
    const offender = red > black ? 'red' : 'black'
    if (Math.max(red,black) === 2) return { mustVary: offender }
    return { end: 'long-chase', winner: opposite(offender) }
  }
}

// 双方各自超过十次的将军不计入有效着数。按单方一手计，按两手一回合，70 回合预警，90 回合自动和。
export function countedPlies(records: TurnRecord[]) {
  const checks = { red: 0, black: 0 }
  let count = 0
  for (const t of records) if (!t.check || ++checks[t.side] <= 10) count++
  return count
}

export const drawLimit=180
export function drawWarning(trail:TurnRecord[]=[]){
  const n=countedPlies(trail)
  return n>=140 && n<drawLimit ? '连续 '+Math.floor(n/2)+' 回合未吃子，满 90 回合判和' : ''
}

export function adjudicate(pos: Position, records: TurnRecord[]): Result | undefined {
  if (pos.pieces.every(p => p.kind === 'general' || p.kind === 'advisor' || p.kind === 'elephant')) {
    return { end: 'material' }
  }
  const repeat = repetition(records, positionKey(pos))
  if (repeat?.end) return repeat
  if (countedPlies(records) >= drawLimit) return { end: 'no-capture' }
  return repeat
}
