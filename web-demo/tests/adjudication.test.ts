// v2.9 至 v2.12。以可实际重放的走子序列验证终局，另用边界样例检查计数与棋例。
import { test } from 'node:test'
import { strictEqual, deepStrictEqual, ok, throws } from 'node:assert'
import { start, move, legalMoves, type Game } from '../src/game.ts'
import { replay, stepsOf } from '../src/record.ts'
import { newChases, countedPlies, positionKey, repetition, type TurnRecord } from '../src/rules/adjudication.ts'
import { choose, createSession, current, undo } from '../src/session.ts'
import { quietLine, redMate, blackMate, setup } from './positions.ts'

const play = (g: Game, seq: number[]) => replay(Array.from({length:seq.length/2},(_,i)=>({
  from:seq[i*2]!, to:seq[i*2+1]!,
})),g)

for (const [side,line] of [['red',redMate],['black',blackMate]] as const) {
  test('R09/R10 '+side+' 重炮杀，完整记录经 JSON 往返重放后各步一致', () => {
    const history = play(start(),line)
    const end = history.at(-1)!
    strictEqual(end.checked,true)
    strictEqual(end.winner,side)
    strictEqual(end.end,'checkmate')
    strictEqual(end.pieces.filter(p=>p.kind==='general').length,2)
    deepStrictEqual(legalMoves(end),[])
    const log = JSON.parse(JSON.stringify(stepsOf(history)))
    deepStrictEqual(replay(log),history)
    throws(()=>replay([...log,{from:0,to:9}]),/无效/)
  })
}

test('R10 悔棋后换着，重放不包含放弃的分支；拒绝损坏棋谱', () => {
  const s = createSession()
  for (const n of [64,67,25,88]) choose(s,n)
  undo(s)
  for (const n of [1,20]) choose(s,n)
  const log = stepsOf(s.history)
  deepStrictEqual(log,[{from:64,to:67},{from:1,to:20}])
  deepStrictEqual(replay(log),s.history)
  throws(()=>replay([...log,{from:0,to:90}]),/第 3 手/)
})

test('R11 编号和数组顺序不影响同形判定，行棋方不同不算同形', () => {
  const g = start()
  const swapped = {...g,pieces:g.pieces.map(p=>({...p,id:100-p.id})).reverse()}
  strictEqual(positionKey(g),positionKey(swapped))
  ok(positionKey(g)!==positionKey({...g,turn:'black'}))
})

const cycle = [64,67,19,22,67,64,22,19]
test('R11 中炮往返两轮，第三次同形判和，锁盘并可重放', () => {
  const s = createSession()
  for (const n of cycle) choose(s,n)
  strictEqual(current(s).end,undefined)
  for (const n of cycle) choose(s,n)
  strictEqual(current(s).end,'repetition')
  strictEqual(current(s).winner,undefined)
  strictEqual(undo(s),false)
  strictEqual(choose(s,64),'ignored')
  deepStrictEqual(replay(stepsOf(s.history)),s.history)
})

test('R11 单方长将负，同一将军局面只出现两次仍可继续', () => {
  const g = setup({20:86,16:12})
  const seq = [12,13,4,3,13,12,3,4]
  const frames = play(g,seq.concat(seq))
  strictEqual(frames[4]!.end,undefined)
  strictEqual(frames.at(-1)!.end,'long-check')
  strictEqual(frames.at(-1)!.winner,'black')
})

test('R11 红车逐着追同一匹无根黑马判红负，换边镜像判黑负', () => {
  const g = setup({16:45,1:38})
  const seq = [45,36,38,49,36,45,49,38]
  const end = play(g,seq.concat(seq)).at(-1)!
  strictEqual(end.end,'long-chase')
  strictEqual(end.winner,'black')
  const other = setup({20:85,4:5,0:44,17:51},'black')
  const reversed = play(other,seq.concat(seq).map(n=>89-n)).at(-1)!
  strictEqual(reversed.end,'long-chase')
  strictEqual(reversed.winner,'red')
})

test('R11 长捉豁免未过河卒、同类车和有根马，炮捉有根车仍计捉', () => {
  function chase(g: Game,from:number,to:number) {
    const next = move(g,from,to)!
    ok(next)
    return newChases(g,next)
  }
  deepStrictEqual(chase(setup({16:36,11:29}),36,27),[])
  deepStrictEqual(chase(setup({16:45,0:38}),45,36),[])
  deepStrictEqual(chase(setup({16:45,1:38,0:2}),45,36),[])
  ok(chase(setup({25:45,0:38,8:2,27:37}),45,36).includes(0))
})

test('R11 挪开挡子造成新攻击计入，维持原威胁不重复计捉', () => {
  const g=setup({16:36,1:38,27:37})
  const next=move(g,37,28)!
  ok(newChases(g,next).includes(1))
  const idle=setup({16:36,1:38,27:54})
  deepStrictEqual(newChases(idle,move(idle,54,45)!),[])
})

test('R11 双方长将、互捉与各捉不同子判和，单方长将优先于长捉', () => {
  const sample = (a: number[],b:number[],r=false,k=false) => repetition(
    Array.from({length:8},(_,i)=>({
      before:i%4?'x':'start',side:i%2?'black':'red',
      check:i%2?k:r, chased:i%2?b:[a[(i/2)%a.length]!],
    })), 'start')
  strictEqual(sample([1],[2],true,true)?.end,'repetition')
  strictEqual(sample([1],[2])?.end,'repetition')
  strictEqual(sample([1,2],[])?.end,'repetition')
  strictEqual(sample([1],[2],true,false)?.winner,'black')
})

test('R11 限着的将军计数按双方分别封顶十次，兵前进照计，吃子才清零', () => {
  const rec: TurnRecord[] = Array.from({length:24},(_,i)=>({
    before:String(i),side:i%2?'red':'black',check:i!==23,chased:[],
  }))
  strictEqual(countedPlies(rec),21)
  const g = move(start(),54,45)!
  strictEqual(g.trail?.length,1)
  strictEqual(move(g,25,88)?.trail?.length,0)
})

test('R11 99 手无吃子可继续，第 100 手自动和，撤回历史不污染重算', () => {
  const frames = quietLine(100)
  strictEqual(frames[99]!.end,undefined)
  const end = frames[100]!
  strictEqual(end.end,'no-capture')
  strictEqual(end.trail?.length,100)
  deepStrictEqual(replay(stepsOf(frames)).at(-1),end)
})

test('R11 将死优先于第 100 手限着，边界吃子清零', () => {
  const trail: TurnRecord[] = Array.from({ length: 99 }, (_, i) => ({
    before: 'unique' + i, side: i % 2 ? 'red' : 'black', check: false, chased: [],
  }))
  const beforeMate = play(start(), redMate.slice(0, -2)).at(-1)!
  const mate = move({ ...beforeMate, trail }, 52, 49)!
  strictEqual(mate.end, 'checkmate')
  strictEqual(mate.winner, 'red')
  const beforeCapture = move(start(), 64, 67)!
  const capture = move({ ...beforeCapture, trail }, 25, 88)!
  strictEqual(capture.end, undefined)
  deepStrictEqual(capture.trail, [])
  strictEqual(trail.length, 99)
})

test('R11 过河卒会被捉，兵追马豁免，假根不能解除追捉', () => {
  const pawn = setup({16:54, 11:47})
  ok(newChases(pawn, move(pawn,54,45)!).includes(11))
  const horse = setup({27:54, 1:36})
  deepStrictEqual(newChases(horse, move(horse,54,45)!), [])
  const pinned = setup({16:42, 1:32, 0:31, 24:76})
  ok(newChases(pinned, move(pinned,42,41)!).includes(1))
})

test('R10/R11 临近第三次同形时悔棋改走，旧分支不参与循环', () => {
  const s = createSession()
  for (const n of cycle.concat(cycle.slice(0,6))) choose(s,n)
  strictEqual(undo(s), true)
  for (const n of [54,45,22,19]) choose(s,n)
  strictEqual(s.history.length, 9)
  strictEqual(current(s).end, undefined)
  deepStrictEqual(replay(stepsOf(s.history)), s.history)
})
