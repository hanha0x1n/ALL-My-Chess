// 单独检查交叉点的点击范围。选子、悔棋和触摸事件另在浏览器中验证。
// 两个示例交叉点的中心分别是 (30, 30) 和 (90, 30)。
import { test } from 'node:test'
import { strictEqual } from 'node:assert'
import { hitsPoint } from '../src/pointHit.ts'

const left = { left: 0, top: 0, width: 60, height: 60 }
const right = { ...left, left: 60 }

test('相隔 60 像素时，距左 28、距右 32 的点击不选中任意一方', () => {
  for (const x of [58, 60, 62]) {
    strictEqual(hitsPoint(x, 30, left), false)
    strictEqual(hitsPoint(x, 30, right), false)
  }
})

test('圆心和半径 27 的边界有效，边界以外无效', () => {
  strictEqual(hitsPoint(30, 30, left), true)
  strictEqual(hitsPoint(57, 30, left), true)
  strictEqual(hitsPoint(63, 30, right), true)
  strictEqual(hitsPoint(30, 2.99, left), false)
})

test('斜向按直线距离判断，矩形四角留空', () => {
  strictEqual(hitsPoint(45, 50, left), true)
  strictEqual(hitsPoint(50, 50, left), false)
})

test('移动棋盘和缩小格子后，按新中心和短边计算范围', () => {
  const cell = { left: 120.5, top: -10, width: 30, height: 32 }
  strictEqual(hitsPoint(135.5, 6, cell), true)
  strictEqual(hitsPoint(135.5, 19.5, cell), true)
  strictEqual(hitsPoint(135.5, 20, cell), false)
  strictEqual(hitsPoint(0, 0, { ...left, width: 0, height: 0 }), false)
})
