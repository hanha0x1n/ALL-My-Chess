// 网页、APK 与房间服务共用的协议。rev 只管棋局，seq 还包含在线状态与聊天。
import type { Setup, Play } from './variant.ts'
import type { Game, Side } from './game.ts'
import type { Clock } from './localMatch.ts'
import type { Step } from './rules/movement.ts'

// 揭棋须走后揭开。旧客户端仍能发起原地翻子，特殊房间要求协议一致。
export const variantVersion=992
export const phrases = ['请多指教', '快点吧', '好棋', '稍等一下'] as const
export type Proposal = 'undo' | 'draw' | 'pause'
export const requests = { undo:'悔棋', draw:'和棋', pause:'暂停' }
export type Action =
  | { type:'configure'; preset:number; opening:Step[]; fen?:string; setup?:Setup }
  | { type:'ready' | 'leave' | 'resume' | 'resign' | 'rematch' }
  | { type:'variant'; play:Play }
  | { type:'move'; from:number; to:number }
  | { type:'ask'; kind:Proposal }
  | { type:'answer'; agree:boolean }
  | { type:'chat'; text:string }
export type Ticket = { code:string; token:string }
export interface RoomView {
  seq:number
  rev:number
  now:number
  round:number
  side:Side
  host:boolean
  opponent:'empty'|'online'|'offline'
  ready:Side[]
  phase:'waiting'|'playing'|'paused'|'ended'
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
