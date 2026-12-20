// 同机双人对局的时间和本地存档。时间统一用毫秒，显示刷新不参与扣时。
// 只保存已验证的走法和用时，恢复时用规则模块重走，绝不直接加载外部棋盘。
import { fromFen, levels, type Options } from './positionCode.ts'
import { isPosition } from './coordinates.ts'
import { replay, stepsOf } from './record.ts'
import { current, type Session } from './session.ts'
import type { Side } from './pieces.ts'

export const returnSeconds = 10
export const presets = [
  { name:'慢棋', minutes:15, seconds:90, opening:30, sandbox:true },
  { name:'快棋', minutes:10, seconds:40, opening:30, sandbox:true },
  { name:'闪电棋', minutes:5, seconds:20, opening:15, sandbox:false },
] as const

// 旧局沿用开局时约定的钟，避免升级时直接超时或丢掉超过 30 秒的历史首手。
const oldPresets = [
  { name:'慢棋', minutes:15, seconds:60 },
  { name:'快棋', minutes:5, seconds:30 },
  { name:'闪电棋', minutes:1, seconds:10 },
] as const
export const settings = { legal:true, lights:true, recent:true, sound:true, voice:true, music:false, jade:false, timedVariants:true }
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

export interface Clock extends Options {
  legacy?: true
  // 第二版存档的闪电棋首手仍按 30 秒校验。
  previousOpening?: true
  preset: number
  startBlack: boolean
  // 每个正式着法对应一个用时，长度始终比局面历史少一。
  spent: number[]
  elapsed: number
  since: number | null
}

export function newClock(preset: number, startBlack: boolean, now: number, untimed=false): Clock {
  return { ...(untimed?{untimed:true}:{}), preset, startBlack, spent:[], elapsed:0, since:now }
}
export function timeUsed(c: Clock, now: number) {
  if(c.untimed)return 0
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
function timing(c:Clock) {
  return (c.legacy ? oldPresets : presets)[c.preset]!
}
// 棋谱为空才是全局首手。恢复、悔棋、落子及存档校验共用这条规则。
function stepLimit(c:Clock, index:number) {
  if (index !== 0 || c.legacy) return timing(c).seconds * 1000
  return (c.previousOpening ? 30 : presets[c.preset]!.opening) * 1000
}
// 先手方可能为黑方。棋盘朝向仅决定显示，与计时归属无关。
const firstBlack=(c:Clock)=>c.fen?.trim().split(/\s+/)[1]==='b'
export function clocks(c: Clock, turn: Side, now: number) {
  // 保留暂停、悔棋需要的手数和运行状态，无时限对局不产生超时或沙盘强退。
  if(c.untimed)return {red:0,black:0,step:0,remaining:Infinity,expired:undefined} as const
  const rule = timing(c)
  const left = { red:rule.minutes*60000, black:rule.minutes*60000 }
  c.spent.forEach((ms,i) => { left[(i+Number(firstBlack(c)))%2 ? 'black' : 'red'] -= ms })
  const limit = stepLimit(c,c.spent.length)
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
  return remaining <= 0 || (turn === bottom && remaining <= returnSeconds*1000)
}

export function snapshot(session: Session, clock: Clock, flipped: boolean) {
  if (session.simulation || current(session).end || session.history.length !== clock.spent.length + 1)
    throw new Error('只能保存进行中的正式对局')
  return JSON.stringify({ version:clock.legacy ? 1 : clock.previousOpening ? 2 : 3, steps:stepsOf(session.history), clock, flipped })
}

export function restore(raw: string) {
  const data = JSON.parse(raw)
  const c: Clock = data?.clock
  const steps = data?.steps
  const natural = (n:number) => Number.isSafeInteger(n) && n >= 0
  if (![1,2,3].includes(data?.version) || !c || !natural(c.preset) || !presets[c.preset] ||
      typeof c.startBlack !== 'boolean' || typeof data.flipped !== 'boolean' ||
      !Array.isArray(steps) || !Array.isArray(c.spent) || c.spent.length !== steps.length ||
      !natural(c.elapsed) || (c.since !== null && !natural(c.since))) throw new Error('存档格式错误')
  if (data.version === 1) c.legacy = true
  else delete c.legacy
  if (data.version === 2 && presets[c.preset]!.opening !== 30) c.previousOpening = true
  else delete c.previousOpening
  if (c.difficulty!==undefined && (!Number.isInteger(c.difficulty)||!levels[c.difficulty]))
    throw Error('棋力参数无效')
  if(c.untimed!==undefined&&(typeof c.untimed!=='boolean'||c.untimed&&!c.fen))throw Error('计时参数无效')
  const initial=c.fen===undefined?undefined:fromFen(c.fen)
  const rule = timing(c)
  const used = [0,0]
  for (const [i,step] of steps.entries()) {
    const cost = c.spent[i]!
    used[i%2] = used[i%2]! + cost
    if (!isPosition(step?.from) || !isPosition(step?.to) || !natural(cost) ||
        (!c.untimed&&(cost >= stepLimit(c,i) || used[i%2]! >= rule.minutes*60000))) throw new Error('走子或计时记录错误')
  }
  const session: Session = { history:replay(steps,initial), selected:null, needsSelection:false }
  if (current(session).end) throw new Error('终局不能续下')
  return { session, clock:c, flipped:data.flipped as boolean }
}
