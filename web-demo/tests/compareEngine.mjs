// 可选的独立对照测试。只调用电脑上已有的皮卡鱼，不将引擎打包到应用。
// 在 web-demo 下运行 node tests/compareEngine.mjs [本地引擎路径]。
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve, dirname } from 'node:path'
import { deepStrictEqual, ok } from 'node:assert/strict'
import { opening } from '../src/pieces.ts'
import { candidates, simulate } from '../src/rules/movement.ts'

const exe = resolve(process.argv[2] || '../../03-素材/引擎/Pikafish-2026-09-06/Pikafish-Windows-x86-64-universal.exe')
const engine = spawn(exe, [], { cwd:dirname(exe), windowsHide:true, stdio:['pipe','pipe','inherit'] })
const lines = createInterface({input:engine.stdout})[Symbol.asyncIterator]()
const uci = at => 'abcdefghi'[at % 9] + (9 - Math.floor(at / 9))
const name = ({from,to}) => uci(from) + uci(to)
let seed = 20261217
const random = () => ((seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296)
async function other(moves) {
  const list = []
  engine.stdin.write('position startpos' + (moves.length ? ' moves ' + moves.join(' ') : '') + '\ngo perft 1\n')
  for (;;) {
    const {done,value} = await lines.next()
    if (done) throw Error('引擎在返回结果前退出')
    if (/^[a-i]\d[a-i]\d:/.test(value)) list.push(value.slice(0,4))
    if (/Nodes searched:/.test(value)) return list.sort()
  }
}

let positions = 0, total = 0
const timeout = setTimeout(()=>engine.kill(),120000)
try {
  for (let game = 0; game < 12; game++) {
    let pos = {pieces:opening(),turn:'red'}
    const moves = []
    for (let ply = 0; ply < 80; ply++) {
      const legal = [...candidates(pos)]
      const expected = await other(moves)
      deepStrictEqual(legal.map(name).sort(), expected, '对照局 '+game+'，路径 '+moves.join(' '))
      total += legal.length
      positions++
      if (!legal.length) break
      const captures = legal.filter(s => pos.pieces.some(p => p.at === s.to))
      const pool = captures.length && random() < .33 ? captures : legal
      const step = pool[Math.floor(random()*pool.length)]
      moves.push(name(step))
      pos = simulate(pos, step.from, step.to)
      ok(pos)
    }
  }
  console.log({seed:20261217, games:12, positions, total, differences:0})
} finally {
  clearTimeout(timeout)
  engine.stdin.end('quit\n')
}
