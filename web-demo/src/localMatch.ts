// 同机双人对局的时间和本地存档。时间统一用毫秒，显示刷新不参与扣时。
// 只保存已验证的走法和用时，恢复时用规则模块重走，绝不直接加载外部棋盘。
import { isPosition } from './coordinates.ts'
import { replay, stepsOf } from './record.ts'
import { current, type Session } from './session.ts'
import type { Side } from './pieces.ts'

export const presets = [
  { name:'慢棋', minutes:15, seconds:60 },
  { name:'快棋', minutes:5, seconds:30 },
  { name:'闪电棋', minutes:1, seconds:10 },
] as const
export const settings = { legal:true, lights:true, recent:true, sound:true }
export type Settings = typeof settings
export const saveKey = 'xiangqi.local.v3'
export const settingsKey = 'xiangqi.preferences.v3'

export function readSettings(raw: string | null): Settings {
  const result = { ...settings }
  try {
    const obj = JSON.parse(raw ?? '{}')
    for (const k of Object.keys(result) as (keyof Settings)[]) {
      if (typeof obj?.[k] === 'boolean') result[k] = obj[k]
    }
  } catch { /* 设置损坏时保留默认值。 */ }
  return result
}

export interface Clock {
  preset: number
  startBlack: boolean
  // 每个正式着法对应一个用时，长度始终比局面历史少一。
  spent: number[]
  elapsed: number
  since: number | null
}

export function newClock(preset: number, startBlack: boolean, now: number): Clock {
  return { preset, startBlack, spent:[], elapsed:0, since:now }
}
export function timeUsed(c: Clock, now: number) {
  return c.elapsed + (c.since === null ? 0 : Math.max(0,now - c.since))
}
export function pause(c: Clock, now: number) {
  c.elapsed = timeUsed(c,now)
  c.since = null
}
export function resume(c: Clock, now: number) {
  if (c.since === null) c.since = now
}
export function completeTurn(c: Clock, now: number) {
  c.spent.push(timeUsed(c,now))
  c.elapsed = 0
  c.since = now
}
// 同机悔棋回到上一步落子前。退回思考者已用的步时保留。
export function takeBack(c: Clock, now: number) {
  const elapsed = c.spent.pop()
  if (elapsed === undefined) return
  c.elapsed = elapsed
  c.since = now
}
export function clocks(c: Clock, turn: Side, now: number) {
  const rule = presets[c.preset]!
  const left = { red:rule.minutes*60000, black:rule.minutes*60000 }
  c.spent.forEach((ms,i) => { left[i%2 ? 'black' : 'red'] -= ms })
  const limit = rule.seconds*1000
  const used = timeUsed(c,now)
  const step = Math.max(0,limit-used)
  // 后台一次跨过两个截止时刻，先到期的限制决定判负原因。
  const first = left[turn] <= limit ? 'game-time' : 'step-time'
  left[turn] = Math.max(0,left[turn]-used)
  const remaining = Math.min(step,left[turn])
  return { ...left, step, remaining, expired: remaining === 0 ? first : undefined } as const
}
export function formatTime(ms: number) {
  const s = Math.ceil(ms/1000)
  return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')
}
export function mustReturn(turn:Side, bottom:Side, remaining:number) {
  return remaining <= 0 || (turn === bottom && remaining <= 5000)
}

export function snapshot(session: Session, clock: Clock, flipped: boolean) {
  if (session.simulation || current(session).end || session.history.length !== clock.spent.length + 1)
    throw new Error('只能保存进行中的正式对局')
  return JSON.stringify({ version:1, steps:stepsOf(session.history), clock, flipped })
}

export function restore(raw: string) {
  const data = JSON.parse(raw)
  const c: Clock = data?.clock
  const steps = data?.steps
  const natural = (n:number) => Number.isSafeInteger(n) && n >= 0
  if (data?.version !== 1 || !c || !natural(c.preset) || !presets[c.preset] ||
      typeof c.startBlack !== 'boolean' || typeof data.flipped !== 'boolean' ||
      !Array.isArray(steps) || !Array.isArray(c.spent) || c.spent.length !== steps.length ||
      !natural(c.elapsed) || (c.since !== null && !natural(c.since))) throw new Error('存档格式错误')
  const rule = presets[c.preset]!
  const used = [0,0]
  for (const [i,step] of steps.entries()) {
    const cost = c.spent[i]!
    used[i%2] = used[i%2]! + cost
    if (!isPosition(step?.from) || !isPosition(step?.to) || !natural(cost) ||
        cost >= rule.seconds*1000 || used[i%2]! >= rule.minutes*60000) throw new Error('走子或计时记录错误')
  }
  const session: Session = { history:replay(steps), selected:null, needsSelection:false }
  if (current(session).end) throw new Error('终局不能续下')
  return { session, clock:c, flipped:data.flipped as boolean }
}
