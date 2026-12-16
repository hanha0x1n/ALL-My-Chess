// 核对标准开局，并跟踪同名棋子在移动、吃子和重开后的身份。
// 直接使用手工核对的编号和字面，避免用生成开局的算法来推导期望值。
import { test } from 'node:test'
import { deepStrictEqual, notStrictEqual, ok, strictEqual } from 'node:assert'
import { move, opening, type Game } from '../src/game.ts'
import { isPosition } from '../src/coordinates.ts'

test('开局有 32 个独立身份，各方 16 枚，没有重叠或越界', () => {
  const pieces = opening()
  strictEqual(pieces.length, 32)
  strictEqual(new Set(pieces.map(p => p.at)).size, 32)
  ok(pieces.every(p => isPosition(p.at)))
  deepStrictEqual(pieces.map(p => p.id).sort((a, b) => a - b), Array.from({ length: 32 }, (_, i) => i))
  for (const side of ['red', 'black']) {
    const own = pieces.filter(p => p.side === side)
    strictEqual(own.length, 16)
    const counts = { rook: 2, horse: 2, elephant: 2, advisor: 2, general: 1, cannon: 2, pawn: 5 }
    for (const [kind, n] of Object.entries(counts)) {
      strictEqual(own.filter(p => p.kind === kind).length, n)
    }
  }
})

test('逐枚核对编号、阵营、种类、显示字和开局交叉点', () => {
  const pieces = opening()
  const kinds = 'rook horse elephant advisor general advisor elephant horse rook cannon cannon pawn pawn pawn pawn pawn'.split(' ')
  const expected = [
    ['black', '車馬象士将士象馬車砲砲卒卒卒卒卒', [0,1,2,3,4,5,6,7,8,19,25,27,29,31,33,35]],
    ['red', '車馬相仕帅仕相馬車炮炮兵兵兵兵兵', [81,82,83,84,85,86,87,88,89,64,70,54,56,58,60,62]],
  ] as const
  for (const [side, faces, points] of expected) {
    points.forEach((at, i) => {
      const id = side === 'black' ? i : i + 16
      deepStrictEqual(pieces.find(p => p.id === id), { id, side, kind: kinds[i], name: faces[i], at })
    })
  }
})

test('炮八平五只改变 25 号红炮的位置，另一枚炮和历史局面不变', () => {
  const start: Game = { pieces: opening(), turn: 'red' }
  const next = move(start, 64, 67)
  ok(next)
  strictEqual(next.pieces.find(p => p.at === 67)?.id, 25)
  strictEqual(next.pieces.find(p => p.at === 70)?.id, 26)
  deepStrictEqual(start.pieces, opening())
})

// 使用自由走子演示构造吃子场景。此处只验证身份和结算，不判断走法是否合法。
test('吃子后只移除被吃的身份，重新开局仍有完整且独立的 32 枚', () => {
  const start: Game = { pieces: opening(), turn: 'red' }
  const next = move(start, 64, 19)
  ok(next)
  strictEqual(next.pieces.length, 31)
  strictEqual(next.pieces.some(p => p.id === 9), false)
  strictEqual(next.pieces.find(p => p.at === 19)?.id, 25)
  const fresh = opening()
  deepStrictEqual(fresh, start.pieces)
  fresh.forEach((piece, i) => notStrictEqual(piece, start.pieces[i]))
})

test('红黑双方都能以将帅种类触发演示终局，终局不再接受走子', () => {
  for (const [turn, from, to] of [['red', 64, 4], ['black', 19, 85]] as const) {
    const end = move({ pieces: opening(), turn }, from, to)
    ok(end)
    strictEqual(end.winner, turn)
    strictEqual(move(end, turn === 'red' ? 0 : 81, 45), undefined)
  }
})
