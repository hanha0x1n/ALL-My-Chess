// 平台协议。同步资料和排位结果分开传输，前端不能用本地棋谱改积分。
import type {Ladder} from './ranking.ts'
import type {Ticket} from './roomProtocol.ts'
import type {Play,Setup} from './variant.ts'
import type {Step} from './rules/movement.ts'
import type {End,Side} from './game.ts'
export type Profile={id:string;login:string;name:string;ladder:Ladder;wins:number;draws:number;losses:number}
export type PublicProfile=Omit<Profile,'ladder'> & {ladder:Pick<Ladder,'tier'|'stars'>}
export type Hub={profile:Profile;board:PublicProfile[];friends:{profile:PublicProfile;status:'friends'|'sent'|'received'}[];
 requests:{id:string;sent:boolean;profile:PublicProfile}[];queueMs:number;queued:boolean;ticket?:Ticket;token?:string}
export type SyncItem={key:string;rev:number;value:unknown}
export type ScoreSheet={timing?:number;fen?:string;opening?:Step[];steps?:Step[];plays?:Play[];setup?:Setup;end:End;winner?:Side}
export type Archive={id:string;played:number;opponent:string;side?:Side;ranked:boolean;record:ScoreSheet}
