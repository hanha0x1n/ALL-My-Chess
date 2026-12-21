// 网页、APK 与房间服务共用的协议。rev 只管棋局，seq 还包含在线状态与聊天。
import type { Setup, Play, Cast, SkillPhase } from './variant.ts'
import type { Game, Side } from './game.ts'
import type { Clock } from './localMatch.ts'
import type { Step } from './rules/movement.ts'

// 特殊房间双方使用相同版本，保证五秒技能时限和棋谱格式一致。
export const variantVersion=11150
export const phrases = ['请多指教', '快点吧', '好棋', '稍等一下'] as const
// 大厅和各玩法开房使用同一份配置。四位房号、密码与席位不属于棋局配置。
export type RoomOptions={untimed?:boolean;preset:number;setup?:Setup;fen?:string}
export function roomMode({setup,fen}:Pick<RoomOptions,'setup'|'fen'>){
  if(setup?.veil==='camp')return '阵营揭棋'
  if(setup?.veil==='mixed')return '纯揭棋'
  if(setup)return fen?'自定义棋局 · 创造模式':'创造模式'
  return fen?'自定义棋局':'普通象棋'
}

export type Proposal = 'undo' | 'draw' | 'pause'
export const requests = { undo:'悔棋', draw:'和棋', pause:'暂停' }
export type Action =
  | ({ type:'configure'; opening:Step[] } & RoomOptions)
  | { type:'ready' | 'leave' | 'resume' | 'resign' | 'rematch' }
  | { type:'variant'; play:Play }
  | { type:'skill'; choice?:Cast }
  | { type:'move'; from:number; to:number }
  | { type:'ask'; kind:Proposal }
  | { type:'answer'; agree:boolean }
  | { type:'chat'; text:string }
export type Ticket = { code:string; token:string }
export interface RoomView {
  managed?:boolean
  ranked?:boolean
  settlement?:import('./ranking.ts').RankResult
  seq:number
  rev:number
  now:number
  round:number
  side:Side
  host:boolean
  opponent:'empty'|'online'|'offline'
  ready:Side[]
  phase:'waiting'|'playing'|'paused'|'ended'
  skillPhase?:SkillPhase
  skillUntil?:number
  prepared?:Cast
  pending?:{ side:Side; kind:Proposal }
  note:string
  clock:Clock
  fen?:string
  opening:Step[]
  setup?:Setup
  plays?:Play[]
  steps:Step[]
  game:Game
  messages:{ id:number; side:Side; text:string }[]
}
