// 平台协议。同步资料和排位结果分开传输，前端不能用本地棋谱改积分。
import type {Ticket} from './roomProtocol.ts'
import type {Play,Setup} from './variant.ts'
import type {Step} from './rules/movement.ts'
import type {End,Side} from './game.ts'
export type Profile={id:string;login:string;name:string;points:number;wins:number;draws:number;losses:number}
export type Hub={profile:Profile;board:Profile[];friends:{profile:Profile;status:'friends'|'sent'|'received'}[];
 requests:{id:string;sent:boolean;profile:Profile}[];queued:boolean;ticket?:Ticket;token?:string}
export type SyncItem={key:string;rev:number;value:unknown}
export type ScoreSheet={fen?:string;opening?:Step[];steps?:Step[];plays?:Play[];setup?:Setup;end:End;winner?:Side}
export type Archive={id:string;played:number;opponent:string;side?:Side;ranked:boolean;record:ScoreSheet}
export const rank=(points:number)=>points>=1300?'大师':points>=1150?'棋士':points>=1050?'高手':points>=950?'进阶':'入门'
