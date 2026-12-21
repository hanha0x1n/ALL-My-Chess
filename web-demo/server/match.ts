// 房间裁判。只有这里能修改正式局面、时钟和席位，网络层只负责收发。
import { advance, afterSkill, beforeSkill, openWindow, type SkillWindow, type Cast, begin, plays, special, validateSetup, type Variant, type Setup } from '../src/variant.ts'
import { randomBytes, randomInt } from 'node:crypto'
import { current, createSession, undo, type Session } from '../src/session.ts'
import { labels, move, type Side } from '../src/game.ts'
import { opposite, type Step } from '../src/rules/movement.ts'
import { clocks, completeTurn, newClock, pause, presets, resume, takeBack } from '../src/localMatch.ts'
import { replay, stepsOf } from '../src/record.ts'
import { isPosition } from '../src/coordinates.ts'
import { fromFen } from '../src/positionCode.ts'
import { requests, type Action, type RoomView } from '../src/roomProtocol.ts'

export class RoomError extends Error {}
function requireThat(value:unknown, message:string): asserts value {
  if (!value) throw new RoomError(message)
}

export class Guest {
  uid?:string
  token = randomBytes(24).toString('hex')
  seen:number
  online = true
  ready = false
  recent = new Set<string>()
  wake?:()=>void
  // 旧客户端可联机下普通棋，但在座期间不可切换到它无法还原的特殊棋谱。
  supportsVariants:boolean
  constructor(now:number,supportsVariants=true) { this.seen=now;this.supportsVariants=supportsVariants }
}

export function roomNumber(rooms:Map<string,Room>) {
  let code:string
  do { code=String(randomInt(1000,10000)) } while (rooms.has(code))
  return code
}

export class Room {
  host:Guest
  players:Partial<Record<Side, Guest>>
  password:string
  seq=0
  rev=0
  round=1
  managed=false
  ranked=false
  settlements=new Map<string,RoomView['settlement']>()
  onResult?:(at:number)=>void
  phase:RoomView['phase']='waiting'
  window?:SkillWindow
  prepared?:Cast
  get skillUntil(){return this.window?.until}
  pending:RoomView['pending']
  note=''
  clock=newClock(0,false,0)
  setup?:Setup
  fen?:string
  opening:Step[]=[]
  match:Session=createSession()
  messages:RoomView['messages']=[]
  closed=false
  constructor(password:string, now:number, supportsVariants=true) {
    requireThat(typeof password==='string' && /^[0-9]{4}$/.test(password),'密码必须为 4 位数字')
    this.password=password
    this.host=new Guest(now,supportsVariants)
    this.players={ red:this.host }
    this.clock.since=null
  }

  changed(note?:string) {
    if (note!==undefined) {
      this.note=note
      this.rev++
    }
    this.seq++
    for (const guest of Object.values(this.players)) guest.wake?.()
  }
  join(password:string,now:number,supportsVariants=true) {
    requireThat(password===this.password,'房间密码错误')
    requireThat(!this.closed && !this.players.black && this.phase==='waiting','房间已满或正在对局')
    requireThat(!(this.setup||this.clock.untimed)||supportsVariants,'请使用 v11.15 或更新的客户端加入特殊对局')
    const guest=new Guest(now,supportsVariants)
    this.players.black=guest
    this.changed('好友已加入')
    return guest
  }
  side(guest:Guest):Side {
    requireThat(!this.closed && Object.values(this.players).includes(guest),'房间已解散或席位已失效')
    return guest===this.players.red?'red':'black'
  }
  touch(guest:Guest,now:number) {
    guest.seen=now
    if (!guest.online) { guest.online=true; this.changed() }
  }
  // 走后窗口和对方走前窗口可以相邻。不限时时仍有阶段，只是没有截止时间。
  startTurn(now:number){
    this.prepared=undefined
    this.window=this.setup?openWindow(current(this.match) as Variant,'before',now,!!this.clock.untimed):undefined
    if(this.window)pause(this.clock,now)
    else resume(this.clock,now)
  }
  closeWindow(now:number,choice?:Cast){
    const phase=this.window!.phase
    if(choice!==undefined){
      const g=current(this.match) as Variant
      const next=phase==='before'?beforeSkill(g,choice):afterSkill(g,choice)
      requireThat(next,'技能或目标不可用')
      if(phase==='before')this.prepared=next.prepared
      else{
        this.match.history[this.match.history.length-1]=next
        if(next.end)return this.finish(now)
      }
    }
    this.window=undefined
    if(phase==='after')this.startTurn(now)
    else resume(this.clock,now)
  }
  // 断线不会停钟。定时检查和每次操作前都先结算超时。
  tick(now:number) {
    for (const player of Object.values(this.players)) {
      if (player.online && now-player.seen>15000) { player.online=false; this.changed() }
    }
    if (this.phase!=='playing') return
    const game=current(this.match)
    // 技能窗口由房间计时。长轮询晚醒也只从实际截止时刻开始扣下一方的时间。
    while(this.window){
      const deadline=this.window.until
      if(deadline===undefined||now<deadline)return
      this.closeWindow(deadline)
      this.changed('技能时间到，已跳过')
    }
    const expired=clocks(this.clock,game.turn,now).expired
    if (expired) this.end(now,expired,opposite(game.turn))
  }
  end(now:number,reason:'agreement'|'resign'|'step-time'|'game-time',winner?:Side) {
    Object.assign(current(this.match),{end:reason,winner})
    this.finish(now)
    this.changed('对局结束')
  }
  finish(now:number) {
    pause(this.clock,now)
    this.pending=undefined
    this.window=undefined;this.prepared=undefined
    this.phase='ended'
    this.onResult?.(now)
  }
  view(guest:Guest,now:number):RoomView {
    const side=this.side(guest)
    const other=this.players[opposite(side)]
    const { trail:_, ...game }=current(this.match)
    // 客户端只按公开操作重建历史。整盘预设身份只保留在房间裁判，不传给任一端。
    const visible:typeof game=this.setup?{turn:game.turn,pieces:game.pieces,checked:game.checked,end:game.end,winner:game.winner,last:game.last}:game
    return { managed:this.managed, ranked:this.ranked, settlement:this.settlements.get(guest.token), setup:this.setup,plays:this.setup?plays(this.match.history):undefined,seq:this.seq, rev:this.rev, now, round:this.round, side, host:this.host===guest,
      opponent:!other?'empty':other.online?'online':'offline',
      ready:(['red','black'] as const).filter(s=>this.players[s]?.ready),
      phase:this.phase, skillPhase:this.window?.phase,prepared:this.prepared,skillUntil:this.skillUntil, pending:this.pending, note:this.note, clock:this.clock,
      fen:this.fen, opening:this.opening, steps:this.setup?[]:stepsOf(this.match.history), game:visible, messages:this.messages }
  }
  // 每次指令带唯一编号和发出时看到的版本。网络重试返回现状，旧局上的操作拒绝执行。
  act(guest:Guest,id:string,rev:number,a:Action,now:number) {
    const side=this.side(guest)
    this.tick(now)
    requireThat(typeof id==='string' && /^[\w-]{1,64}$/.test(id) && a && typeof a.type==='string','操作格式错误')
    if (guest.recent.has(id)) return
    if (a.type!=='chat') requireThat(rev===this.rev,'局面已更新，请确认后重试')
    this.apply(guest,side,a,now)
    guest.recent.add(id)
    if (guest.recent.size>128) guest.recent.delete(guest.recent.values().next().value!)
  }
  apply(guest:Guest,side:Side,a:Action,now:number) {
    const other=this.players[opposite(side)]
    if (a.type==='chat') {
      requireThat(typeof a.text==='string' && a.text.trim() && a.text.length<=80,'请输入 1 至 80 个字')
      this.messages.push({id:this.seq+1,side,text:a.text.trim()})
      if (this.messages.length>20) this.messages.shift()
      this.changed()
      return
    }
    if(this.managed)requireThat(a.type!=='rematch','请回棋友大厅重新邀请或匹配')
    if(this.ranked)requireThat(a.type!=='configure'&&a.type!=='ready'&&!(a.type==='ask'&&a.kind!=='draw'),'排位赛不可更改规则、暂停或悔棋')
    if (a.type==='leave') {
      requireThat(this.phase==='waiting' || this.phase==='ended','请先认输或结束对局')
      if (this.managed||guest===this.host) this.closed=true
      else {
        // 再来一局可能交换过红黑。换客人时恢复房主执红，清空上一位的聊天。
        this.players={ red:this.host }
        this.host.ready=false
        this.phase='waiting'
        this.messages=[]
        this.reset()
      }
      guest.wake?.()
      this.changed('好友已离开')
      return
    }
    if (a.type==='configure') {
      requireThat(this.phase==='waiting' && guest===this.host,'只有房主可在开局前设置')
      requireThat(Number.isInteger(a.preset) && presets[a.preset] && Array.isArray(a.opening) &&
        a.opening.length<=80 && a.opening.length%2===0,'请指定时限及至多 80 手的完整回合')
      const opening=a.opening.map(step=>{
        requireThat(isPosition(step?.from) && isPosition(step?.to),'棋谱点位无效')
        return {from:step.from,to:step.to}
      })
      requireThat(a.fen===undefined || (typeof a.fen==='string' && a.fen.length<=150 && !opening.length),'局面码和起始棋谱请二选一')
      requireThat(a.untimed===undefined||typeof a.untimed==='boolean'&&(!a.untimed||!!(a.setup||a.fen)),'普通象棋必须计时')
      if(a.setup!==undefined||a.untimed)requireThat(Object.values(this.players).every(p=>p.supportsVariants),'在座客户端版本过旧，升级后才能切换特殊玩法')
      let last,setup:Setup|undefined
      try {
        if(a.setup!==undefined){
          setup=validateSetup(a.setup)
          if(!special(setup)||opening.length)throw Error()
        }
        last=setup?begin(setup,a.fen):a.fen!==undefined ? fromFen(a.fen) : replay(opening).at(-1)!
      } catch { throw new RoomError(a.setup?'玩法或初始局面无效':'起始棋谱有非法走法') }
      requireThat(!last.end,'起始局面已经结束')
      this.setup=setup
      this.fen=a.fen
      this.opening=opening
      this.clock.untimed=a.untimed||undefined
      this.clock.preset=a.untimed?0:a.preset
      this.reset(last)
      this.changed('设置已更新，请双方重新准备')
      return
    }
    if (a.type==='ready' || a.type==='rematch') {
      const again=a.type==='rematch'
      requireThat(this.phase===(again?'ended':'waiting'),'当前无法准备')
      guest.ready=!guest.ready
      if (guest.ready && other?.ready && other.online) {
        if (again) {
          this.players={red:this.players.black!,black:this.players.red!}
          this.round++
        }
        this.reset()
        this.startTurn(now)
        this.phase='playing'
        this.changed(again?'换边开局':'双方已准备')
      } else {
        // 双方可能在同一版本上同时按准备。只刷新在线信息，无需让对方重按。
        this.note=labels[side]+(guest.ready?'已准备':'取消准备')
        this.changed()
      }
      return
    }
    requireThat(this.phase==='playing' || this.phase==='paused','对局未开始或已经结束')
    if (a.type==='resign') return this.end(now,'resign',opposite(side))
    if (a.type==='resume' && this.phase==='paused') {
      resume(this.clock,now)
      this.phase='playing'
      this.changed('继续对局')
      return
    }
    requireThat(this.phase==='playing','对局已暂停')
    const game=current(this.match)
    if(this.window){
      const caster=this.window.phase==='before'?game.turn:opposite(game.turn)
      requireThat(a.type==='skill'&&side===caster,'请等待本手技能结算')
      this.closeWindow(now,a.choice)
      this.changed(a.choice?'':'已跳过技能')
      return
    }
    if(a.type==='variant'){
      requireThat(this.setup && side===game.turn,'模式不符或还没轮到你')
      const board=this.prepared?beforeSkill(game as Variant,this.prepared):game as Variant
      const next=board&&advance(board,a.play)
      requireThat(next,'该操作不符合房间规则')
      completeTurn(this.clock,now)
      this.match.history.push(next)
      this.pending=undefined
      if(next.end)this.finish(now)
      else{
        this.prepared=undefined
        this.window=openWindow(next,'after',now,!!this.clock.untimed)
        if(this.window)pause(this.clock,now)
        else this.startTurn(now)
      }
      this.changed(next.end?'对局结束':'')
      return
    }
    if (a.type==='move') {
      requireThat(!this.setup,'请按本局的特殊规则操作')
      requireThat(side===game.turn,'还没轮到你')
      requireThat(isPosition(a.from) && isPosition(a.to),'坐标无效')
      const next=move(game,a.from,a.to)
      requireThat(next,'走法不合法')
      completeTurn(this.clock,now)
      this.match.history.push(next)
      this.pending=undefined
      if (next.end) this.finish(now)
      this.changed(next.end?'对局结束':'')
      return
    }
    if (a.type==='ask') {
      requireThat(!this.pending && typeof a.kind==='string' && Object.hasOwn(requests,a.kind),'已有请求或请求无效')
      requireThat(a.kind!=='undo' || this.match.history.length>(game.turn===side?2:1),'无棋可悔')
      this.pending={kind:a.kind,side}
      this.changed(labels[side]+'请求'+requests[a.kind])
      return
    }
    if (a.type==='answer') {
      const request=this.pending
      requireThat(request && request.side!==side && typeof a.agree==='boolean','没有待答复的请求')
      this.pending=undefined
      if (!a.agree) return this.changed(labels[side]+'拒绝'+requests[request.kind])
      if (request.kind==='draw') return this.end(now,'agreement')
      if (request.kind==='pause') {
        pause(this.clock,now)
        this.phase='paused'
      } else {
        // 退至请求者上次走棋之前，保留该步已经用掉的时间。
        do {
          undo(this.match)
          takeBack(this.clock,now)
        } while (current(this.match).turn!==request.side && this.match.history.length>1)
        this.startTurn(now)
      }
      this.changed(labels[side]+'同意'+requests[request.kind])
      return
    }
    throw new RoomError('未知操作')
  }
  reset(initial?:Session['history'][number]) {
    this.window=undefined;this.prepared=undefined
    this.clock=newClock(this.clock.preset,false,0,this.clock.untimed)
    this.clock.since=null
    this.clock.fen=this.fen
    this.match={...createSession(),history:[initial??(this.setup?begin(this.setup,this.fen):this.fen?fromFen(this.fen):replay(this.opening).at(-1)!)]}
    for (const player of Object.values(this.players)) player.ready=false
    this.pending=undefined
  }
}
