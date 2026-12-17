// 用行棋前的位置生成中文棋谱。路数永远从走子方右手开始，与屏幕朝向无关。
import { coordinates } from './coordinates.ts'
import type { Piece, Side } from './pieces.ts'
import type { Position, Step } from './rules/movement.ts'

const digit = (n: number, side: Side) => side === 'red' ? '〇一二三四五六七八九'[n]! : String(n)
const file = (column: number, side: Side) => digit(side === 'red' ? 9 - column : column + 1, side)

// 棋谱采用常用字，与木质棋面上的俥、傌等字形分开。
function prefix(pieces: Piece[], p: Piece) {
  const { side, kind, at } = p
  const name = ({ rook:'車', horse:'马', cannon:'炮' } as Partial<Record<Piece['kind'],string>>)[kind] ?? p.name
  const column = coordinates(at).column
  const peers = pieces.filter(q => q.side === side && q.kind === kind)
  const stack = peers.filter(q => coordinates(q.at).column === column)
    .sort((a,b) => side === 'red' ? a.at-b.at : b.at-a.at)
  // 士、象同路时行进方向已能区分。其余同路多子区分前、中、后。
  if (stack.length < 2 || kind === 'advisor' || kind === 'elephant') return name + file(column,side)
  const index = stack.indexOf(p)
  const place = index === 0 ? '前' : index === stack.length-1 ? '后' :
    stack.length === 3 ? '中' : digit(index+1,side)
  const other = peers.filter(q => !stack.includes(q)).map(q => coordinates(q.at).column)
  return place + (kind === 'pawn' && new Set(other).size < other.length ? file(column,side) : name)
}

export function notation(pos: Position, step: Step) {
  const p = pos.pieces.find(q => q.at === step.from)
  if (!p) throw Error('棋谱起点没有棋子')
  const a = coordinates(step.from), b = coordinates(step.to)
  const advance = (b.row - a.row) * (p.side === 'red' ? -1 : 1)
  const verb = advance === 0 ? '平' : advance > 0 ? '进' : '退'
  const suffix = a.column === b.column ? digit(Math.abs(advance),p.side) : file(b.column,p.side)
  return prefix(pos.pieces,p) + verb + suffix
}
