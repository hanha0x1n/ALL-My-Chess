// v2.9 至 v2.12。以可实际重放的走子序列验证终局，另用边界样例检查计数与棋例。
import { test } from 'node:test'
import { strictEqual, deepStrictEqual, ok, throws } from 'node:assert'
import { start, move, legalMoves, type Game } from '../src/game.ts'
import { moveHints } from '../src/boardView.ts'
import { suggest } from '../src/advice.ts'
import { newClock, restore, snapshot } from '../src/localMatch.ts'
import { replay, stepsOf } from '../src/record.ts'
import { newChases, countedPlies, positionKey, repetition, type TurnRecord } from '../src/rules/adjudication.ts'
import { choose, createSession, current, sandbox, undo } from '../src/session.ts'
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

test('R11 单方长将只禁责任方下一手将军，改用另一条线将军也受限', () => {
  const seq = [12,13,4,3,13,12,3,4]
  for (const side of ['red','black'] as const) {
    const g = side==='red' ? setup({20:86,16:12}) : setup({4:3,20:85,0:77},'black')
    const at = (n:number) => side==='red' ? n : 89-n
    const frames = play(g,seq.concat(seq).map(at))
    strictEqual(frames[4]!.mustVary,undefined)
    const limited=frames.at(-1)!
    strictEqual(limited.end,undefined)
    strictEqual(limited.winner,undefined)
    strictEqual(limited.mustVary,side)
    const hints=moveHints(limited,at(12))
    for (const to of [13,3]) {
      strictEqual(hints.has(at(to)),false)
      strictEqual(move(limited,at(12),at(to)),undefined)
    }
    ok(hints.has(at(21)))
    const suggestion=suggest(limited)!
    strictEqual(move(limited,suggestion.from,suggestion.to)?.checked,false)
    const next=move(limited,at(12),at(21))!
    strictEqual(next.mustVary,undefined)
    strictEqual(next.end,undefined)
    deepStrictEqual(replay(stepsOf(frames),g),frames)
  }
})

test('R11 第三次同形发生在将军手，防守方仍可应将',()=>{
  const g=setup({20:86,16:13},'black')
  const seq=[4,3,13,12,3,4,12,13]
  const pending=play(g,seq.concat(seq)).at(-1)!
  strictEqual(pending.turn,'black')
  strictEqual(pending.mustVary,'red')
  const reply=move(pending,4,3)!
  strictEqual(reply.mustVary,'red')
  strictEqual(move(reply,13,12),undefined)
  ok(move(reply,13,22))
})

test('R11 实战拒绝长将不换手、不写记录，沙盘、保存、恢复与悔棋同样执行',()=>{
  const s=createSession()
  for (const n of [64,46,5,13,46,50,13,21,54,45,25,16,56,47,16,14,50,49,4,5,49,50,5,4,50,49,4,5,49,50,5,4]) choose(s,n)
  const c=newClock(0,false,0)
  c.spent=Array(16).fill(1)
  const restored=restore(snapshot(s,c,false)).session
  for(const session of [restored,sandbox(current(s)),s]) {
    const frame=current(session), count=session.history.length
    strictEqual(frame.mustVary,'red')
    strictEqual(choose(session,50),'selected')
    strictEqual(choose(session,49),'long-check')
    strictEqual(current(session),frame)
    strictEqual(session.history.length,count)
    strictEqual(session.selected,50)
    strictEqual(choose(session,51),'moved')
    strictEqual(current(session).mustVary,undefined)
    ok(undo(session))
    strictEqual(current(session).mustVary,'red')
  }
  ok(undo(s))
  strictEqual(current(s).mustVary,undefined)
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
  deepStrictEqual(sample([1],[2],true,false),{mustVary:'red'})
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

test('R11 179 手无吃子可继续，第 180 手自动和，撤回历史不污染重算', () => {
  const frames = quietLine(180)
  strictEqual(frames[179]!.end,undefined)
  const end = frames[180]!
  strictEqual(end.end,'no-capture')
  strictEqual(end.trail?.length,180)
  deepStrictEqual(replay(stepsOf(frames)).at(-1),end)
})

test('R11 将死优先于第 180 手限着，边界吃子清零', () => {
  const trail: TurnRecord[] = Array.from({ length: 179 }, (_, i) => ({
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
  strictEqual(trail.length, 179)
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
