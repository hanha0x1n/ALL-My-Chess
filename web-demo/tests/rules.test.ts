// v2.2 至 v2.9。每个编号对应棋规与验收文档中的一类案例。
// 使用固定预期和红黑镜像，不从规则实现本身推算答案。
import { test } from 'node:test'
import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { move, legalMoves, start, evaluate, type Game } from '../src/game.ts'
import { attackers, candidates, captureInfo, inCheck, simulate, opposite, type Position } from '../src/rules/movement.ts'
import { setup } from './positions.ts'

function mirror(pos: Position): Game {
  return { turn:opposite(pos.turn), pieces:pos.pieces.map(p => ({...p, side:opposite(p.side), at:89-p.at})) }
}

function expectBoth(game: Game, from: number, to: number, allowed: boolean) {
  strictEqual(!!simulate(game,from,to),allowed,from+' → '+to)
  strictEqual(!!simulate(mirror(game),89-from,89-to),allowed,'镜像 '+from+' → '+to)
}

test('R02 红先、错误阵营、空起点、吃己方和越界均不改变局面', () => {
  const g = start(), copy = structuredClone(g)
  for (const [from,to] of [[19,22],[45,46],[81,82],[64,64],[64,-1],[90,3],[66.1,67]]) {
    strictEqual(move(g,from!,to!),undefined)
  }
  deepStrictEqual(g,copy)
  const next = move(g,64,67)!
  strictEqual(next.turn,'black')
  strictEqual(move(next,70,69),undefined)
})

test('R03 车不能斜走、穿子或绕过行尾', () => {
  const g = setup({16:45,11:48})
  expectBoth(g,45,48,true)
  for (const to of [49,55,44]) expectBoth(g,45,to,false)
  expectBoth(g,45,0,true)
})

for (const screens of [0,1,2]) {
  test('R03 炮架数为 '+screens+' 时的移动与吃子', () => {
    const blockers: Record<number,number> = {}
    if (screens >= 1) blockers[27]=46
    if (screens >= 2) blockers[12]=47
    expectBoth(setup({25:45,11:49,...blockers}),45,49,screens===1)
    expectBoth(setup({25:45,...blockers}),45,49,screens===0)
  })
}

test('R04 马的八个方向分别检查腿，隔着己方和对方都不能跳', () => {
  const g = setup({17:40})
  deepStrictEqual(legalMoves(g,40).map(m=>m.to),[21,23,29,33,47,51,57,59])
  for (const [leg,a,b] of [[31,21,23],[39,29,47],[41,33,51],[49,57,59]] as const) {
    for (const id of [11,27]) {
      const blocked = setup({17:40,[id]:leg})
      expectBoth(blocked,40,a,false)
      expectBoth(blocked,40,b,false)
      strictEqual(legalMoves(blocked,40).length,6)
    }
  }
})

test('R04 象眼、河界和边线，两方对称', () => {
  expectBoth(setup({18:83}),83,63,true)
  expectBoth(setup({18:83,27:73}),83,63,false)
  expectBoth(setup({18:63}),63,47,true)
  expectBoth(setup({18:47}),47,31,false)
})

test('R05 士仅在九宫斜行，将帅不能斜走或出宫', () => {
  expectBoth(setup({19:86}),86,76,true)
  expectBoth(setup({19:86}),86,78,false)
  expectBoth(setup({19:86}),86,77,false)
  const g = setup({27:58})
  expectBoth(g,84,75,true)
  expectBoth(g,84,76,false)
  expectBoth(g,84,83,false)
  expectBoth(setup({20:75}),75,66,true)
  expectBoth(setup({20:66}),66,57,false)
})

test('R05 兵卒过河前后与底线，不能后退', () => {
  for (const [from,to,valid] of [[45,36,true],[45,46,false],[45,54,false],[36,37,true],
    [36,45,false],[36,27,true],[0,1,true],[0,9,false],[0,8,false]] as const) {
    expectBoth(setup({27:from}),from,to,valid)
  }
})

test('R06 有根、无根和假根按吃后实际能否回吃区分', () => {
  const g = setup({16:41,11:32,0:31})
  strictEqual(captureInfo(g.pieces,41,32)?.root,'protected')
  strictEqual(captureInfo(setup({16:41,11:32}).pieces,41,32)?.root,'unprotected')
  const pinned = setup({16:41,11:32,0:31,24:76})
  const info = captureInfo(pinned.pieces,41,32)!
  strictEqual(info.root,'pinned')
  strictEqual(info.defenders[0]!.id,0)
  strictEqual(info.replies.length,0)
  strictEqual(captureInfo(pinned.pieces,31,41),undefined)
  strictEqual(captureInfo(mirror(pinned).pieces,48,57)?.root,'pinned')
})

test('R06 吃子方离开原位会移走炮架，几何保护不能代替合法保护', () => {
  const g = setup({9:27,16:29,11:31})
  ok(attackers(g.pieces,31,'black').some(p=>p.id===9))
  strictEqual(captureInfo(g.pieces,29,31)?.root,'unprotected')
})

test('R07 抽走中间唯一棋子导致照面，禁止；纵向继续遮挡可走', () => {
  const g = setup({20:85,16:49})
  expectBoth(g,49,48,false)
  expectBoth(g,49,40,true)
  ok(inCheck(setup({20:85}).pieces,'red'))
  strictEqual(simulate(setup({20:85}),85,4),undefined)
})

test('R07 被将时只能垫子、吃掉将军子或安全移将', () => {
  const g = setup({20:85,0:49,16:45,24:54})
  ok(inCheck(g.pieces,'red'))
  expectBoth(g,54,58,true)
  expectBoth(g,45,49,true)
  expectBoth(g,85,86,true)
  expectBoth(g,85,76,false)
  expectBoth(g,54,55,false)
})

test('R07 炮将可移炮架或加第二架；马将可塞马腿', () => {
  const cannon = setup({9:30,16:57,24:63})
  ok(inCheck(cannon.pieces,'red'))
  expectBoth(cannon,57,58,true)
  expectBoth(cannon,63,66,true)
  const horse = setup({1:67,16:72})
  ok(inCheck(horse.pieces,'red'))
  expectBoth(horse,72,76,true)
})

test('R08 试走和提前停止枚举均不改棋盘，开局深度 1 至 3 逐层计数', () => {
  const g = start(), saved = structuredClone(g)
  function perft(pos: Position, n: number): number {
    let sum = 0
    for (const m of candidates(pos)) sum += n===1 ? 1 : perft(simulate(pos,m.from,m.to)!,n-1)
    return sum
  }
  candidates(g).next()
  deepStrictEqual([1,2,3].map(n=>perft(g,n)),[44,1920,79666])
  deepStrictEqual(g,saved)
})

test('R09 困毙未受将但无着，同样判负；将帅始终留在盘上', () => {
  const next = move(setup({16:23}),23,14)!
  strictEqual(next.checked,false)
  strictEqual(next.end,'stalemate')
  strictEqual(next.winner,'red')
  strictEqual(next.pieces.filter(p=>p.kind==='general').length,2)
  strictEqual(evaluate(mirror(next)).winner,'black')
  deepStrictEqual(legalMoves(next),[])
})

test('R09 双方只剩将帅和士象，裁定无进攻子力和棋', () => {
  strictEqual(evaluate(setup({19:86,2:2})).end,'material')
})
