// 局内棋谱保存每手的起终点。重新播放时从开局重新执行规则，不信任外部胜负和吃子信息。
// 重放独立生成历史，不会更改正在进行的棋局。本地续局由 localMatch.ts 校验并调用本文件。
import { move, start, type Game } from './game.ts'
import type { Step } from './rules/movement.ts'

export function stepsOf(history: Game[]): Step[] {
  return history.slice(1).map(game => {
    if (!game.last) throw new Error('棋谱缺少走子记录')
    return { ...game.last }
  })
}

export function replay(steps: readonly Step[], initial: Game = start()): Game[] {
  const frames = [initial]
  for (const [i, step] of steps.entries()) {
    const next = step && move(frames[i]!, step.from, step.to)
    if (!next) throw new Error('棋谱第 ' + (i + 1) + ' 手无效')
    frames.push(next)
  }
  return frames
}
