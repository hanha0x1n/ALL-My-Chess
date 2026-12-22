// 在线平台只依赖 Node 自带的 SQLite。账号、好友、同步项与终局持久化，排队和席位随进程存在。
import {mergeProgress,validProgress} from '../src/endgameProgress.ts'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes,randomUUID,randomInt,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {initialRank,matchRange,settleRank,type Ladder} from '../src/ranking.ts'
import {Room,RoomError,roomNumber} from './match.ts'
import type {Ticket} from '../src/roomProtocol.ts'
import type {Profile,SyncItem} from '../src/platformTypes.ts'

function check(ok:unknown,message:string):asserts ok{if(!ok)throw new RoomError(message)}
const digest=(s:string)=>createHash('sha256').update(s).digest('hex')
export const makeKey=(pass:string,salt:string)=>new Promise<Buffer>((resolve,reject)=>
  scrypt(pass,salt,64,(e,k)=>e?reject(e):resolve(k)))
type User=Profile & {salt:string;secret:string}
type Input=Record<string,unknown>
export const nickname=(name:unknown)=>{
  check(typeof name==='string'&&/^[\p{L}\p{N}_-]{2,16}$/u.test(name),'昵称需 2 至 16 个汉字、字母、数字或短横线')
  return name
}
export function openDatabase(file:string){
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true})
  const db=new DatabaseSync(file)
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,login TEXT NOT NULL UNIQUE,name TEXT NOT NULL,salt TEXT,secret TEXT,
      points INTEGER DEFAULT 1000,wins INTEGER DEFAULT 0,losses INTEGER DEFAULT 0,draws INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS ladder(uid TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS ladder_order ON ladder(json_extract(data,'$.tier') DESC,json_extract(data,'$.stars') DESC);
    CREATE TABLE IF NOT EXISTS sessions(key TEXT PRIMARY KEY,uid TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS friends(sender TEXT,receiver TEXT,accepted INTEGER DEFAULT 0,PRIMARY KEY(sender,receiver));
    CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,red TEXT,black TEXT,winner TEXT,ranked INTEGER,played INTEGER,record TEXT);
    CREATE TABLE IF NOT EXISTS endgames(uid TEXT PRIMARY KEY,progress TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS items(uid TEXT,key TEXT,rev INTEGER,value TEXT,PRIMARY KEY(uid,key));
  `)
  db.exec(`CREATE TABLE IF NOT EXISTS bans(uid TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,stamp INTEGER,uid TEXT,action TEXT,detail TEXT,reason TEXT)`)
  return db
}
export function platform(rooms:Map<string,Room>,file=':memory:'){
  const db=openDatabase(file)
  const blocked=(id:string)=>!!db.prepare('SELECT 1 FROM bans WHERE uid=?').get(id)
  const active=(key:string,now:number)=>!!db.prepare('SELECT 1 FROM sessions WHERE key=? AND expires>?').get(key,now)
  // 保留原积分和棋谱，首次参与星级排位从黑铁Ⅳ开始。首次入队时间与心跳分开记录。
  const waiting=new Map<string,{start:number;alive:number;tier:number;key:string}>()
  const invites=new Map<string,{from:string;to:string;until:number;key:string}>()
  const seats=new Map<string,Ticket>()
  const columns='u.id,u.login,u.name,u.wins,u.losses,u.draws,l.data'
  const profile=(row:Record<string,unknown>):Profile=>{
    const {data,...rest}=row
    return {...rest,ladder:data?JSON.parse(String(data)):initialRank()} as Profile
  }
  const find=(id:string)=>{
    const row=db.prepare('SELECT '+columns+' FROM users u LEFT JOIN ladder l ON l.uid=u.id WHERE u.id=?').get(id)
    return row?profile(row):undefined
  }
  const visible=({ladder,...rest}:Profile)=>({...rest,ladder:{tier:ladder.tier,stars:ladder.stars}})
  const seat=(id:string)=>{
    const ticket=seats.get(id)
    if(!ticket)return
    const room=rooms.get(ticket.code)
    if(room&&!room.closed&&Object.values(room.players).some(p=>p.token===ticket.token))return ticket
    seats.delete(id)
  }
  const free=(id:string)=>{
    const place=seat(id)
    return !place||rooms.get(place.code)?.phase==='ended'
  }
  // 仅由裁判触发。重复回调命中同一局号时不会再次加分。
  function settle(id:string,room:Room,red:string,black:string,now:number){
    const view=room.view(room.host,now)
    check(view.game.end,'尚未结束')
    const {steps,plays,setup,fen,opening,game}=view
    const record=JSON.stringify({timing:setup?2:undefined,steps,plays,setup,fen,opening,end:game.end,winner:game.winner})
    const winner=game.winner==='red'?red:game.winner==='black'?black:null
    const results=new Map<string,Ladder['last']>()
    db.exec('BEGIN IMMEDIATE')
    try{
      const inserted=db.prepare('INSERT OR IGNORE INTO games VALUES(?,?,?,?,?,?,?)').run(id,red,black,winner,+!!room.ranked,now,record)
      if(inserted.changes&&room.ranked){
        for(const player of Object.values(room.players)){
          const uid=player.uid!
          const outcome=winner===null?'和':winner===uid?'胜':'负'
          const next=settleRank(find(uid)!.ladder,outcome)
          db.prepare('INSERT OR REPLACE INTO ladder(uid,data) VALUES(?,?)').run(uid,JSON.stringify(next))
          db.prepare('UPDATE users SET wins=wins+?,losses=losses+?,draws=draws+? WHERE id=?')
            .run(+(outcome==='胜'),+(outcome==='负'),+(outcome==='和'),uid)
          results.set(player.token,next.last)
        }
      }
      db.exec('COMMIT')
      if(results.size)room.settlements=results
    }catch(err){db.exec('ROLLBACK');throw err}
  }
  function pair(a:string,b:string,ranked:boolean,now:number){
    check(a!==b&&free(a)&&free(b),'一方已有对局')
    check(rooms.size<100,'房间已满')
    const [red,black]=ranked&&randomInt(2)?[b,a]:[a,b]
    const code=roomNumber(rooms)
    const password=String(randomInt(10000)).padStart(4,'0')
    const r=new Room(password,now),guest=r.join(password,now)
    const id=randomUUID()
    r.managed=true
    r.host.uid=red;guest.uid=black
    r.onResult=at=>settle(id,r,red,black,at)
    if(ranked){
      r.clock.preset=0 // 普通排位固定慢棋，玩家不能修改预设。
      r.act(r.host,'auto-red',r.rev,{type:'ready'},now)
      r.act(guest,'auto-black',r.rev,{type:'ready'},now)
    }
    r.ranked=ranked
    rooms.set(code,r)
    seats.set(red,{code,token:r.host.token});seats.set(black,{code,token:guest.token})
    waiting.delete(a);waiting.delete(b)
    for(const [key,i] of invites)if([i.from,i.to].some(x=>x===a||x===b))invites.delete(key)
  }
  function auth(token:unknown,now:number){
    check(typeof token==='string'&&token.length===64,'请重新登录')
    const uid=db.prepare('SELECT uid FROM sessions WHERE key=? AND expires>?').get(digest(token),now)?.uid
    check(typeof uid==='string'&&!blocked(uid),'登录已过期，请重新登录')
    return uid
  }
  // 双方均满足当前范围再配对。相同距离按入队顺序。轮询也触发复查，空队列无需计时器。
  function search(uid:string,now:number){
    const self=waiting.get(uid)
    if(!self||!free(uid)||rooms.size>=100)return
    self.alive=now
    let best:string|undefined,nearest=Infinity
    for(const [id,other] of waiting){
      if(uid===id||!free(id))continue
      const distance=Math.abs(self.tier-other.tier)
      if(distance<nearest&&distance<=matchRange(now-Math.max(self.start,other.start))){
        nearest=distance
        best=id
      }
    }
    if(best)pair(uid,best,true,now)
  }
  function state(uid:string,now:number){
    const links=db.prepare('SELECT * FROM friends WHERE sender=? OR receiver=?').all(uid,uid)
    const friends=links.map(l=>({profile:visible(find(String(l.sender===uid?l.receiver:l.sender))!),status:l.accepted?'friends':l.sender===uid?'sent':'received'}))
    const requests=[...invites].filter(([,i])=>i.from===uid||i.to===uid).map(([id,i])=>({id,sent:i.from===uid,profile:visible(find(i.from===uid?i.to:i.from)!)}))
    const board=db.prepare(`SELECT ${columns} FROM ladder l JOIN users u ON l.uid=u.id
      ORDER BY json_extract(l.data,'$.tier') DESC,json_extract(l.data,'$.stars') DESC,u.wins DESC,u.login LIMIT 100`).all().map(row=>visible(profile(row)))
    const queueMs=now-(waiting.get(uid)?.start??now)
    return {profile:find(uid),friends,requests,board,queueMs,queued:waiting.has(uid),ticket:seat(uid)}
  }
  function library(uid:string){
    const items=db.prepare('SELECT key,rev,value FROM items WHERE uid=?').all(uid).map(i=>({...i,value:JSON.parse(String(i.value))}))
    const games=db.prepare('SELECT * FROM games WHERE red=? OR black=? ORDER BY played DESC').all(uid,uid).map(g=>({
      id:g.id,side:g.red===uid?'red':'black',opponent:find(String(g.red===uid?g.black:g.red))?.name,
      played:g.played,ranked:!!g.ranked,record:JSON.parse(String(g.record))}))
    return {items,games}
  }
  // 每项独立比较基线版本，重发相同值视为成功，冲突交给用户选择。
  function put(uid:string,entry:SyncItem){
    check(entry&&typeof entry.key==='string'&&/^(prefs|position|variantPosition|creation|(?:record|note|star)\.[a-z0-9-]{1,80})$/.test(entry.key),'资料名称无效')
    const {key,rev,value}=entry
    const text=JSON.stringify(value)
    check(Number.isSafeInteger(rev)&&text&&text.length<240000,'同步内容过大或版本错误')
    check(key.startsWith('star.')?typeof value==='boolean':key.startsWith('note.')?typeof value==='string'&&value.length<=2000:
      key==='position'||key==='variantPosition'?typeof value==='string'&&value.length<1000:
      !!value&&typeof value==='object'&&!Array.isArray(value),'资料格式无效')
    const prior=db.prepare('SELECT rev,value FROM items WHERE uid=? AND key=?').get(uid,key)
    if(prior?.value===text)return {rev:prior.rev}
    check(prior||rev===0,'服务端缺少原始版本，请保留本机数据')
    if((prior?.rev??0)!==rev)return {conflict:{key,rev:prior!.rev,value:JSON.parse(String(prior!.value))}}
    if(!prior)check(Number(db.prepare('SELECT count(*) AS n FROM items WHERE uid=?').get(uid)?.n)<3000,'账号资料已满，请先备份')
    db.prepare('INSERT OR REPLACE INTO items VALUES(?,?,?,?)').run(uid,key,rev+1,text)
    return {rev:rev+1}
  }
  // 本机管理员可从另一条数据库连接注销会话。新登录不能继承已失效会话的排队或邀请。
  function prune(now:number){
    for(const [id,at] of waiting)if(now-at.alive>15000||!active(at.key,now)||at.tier!==find(id)?.ladder.tier)waiting.delete(id)
    for(const [id,i] of invites)if(i.until<now||!active(i.key,now)||blocked(i.to))invites.delete(id)
  }
  async function call(data:Input,now=Date.now()){
    const {op,token}=data
    if(op==='register'||op==='login'){
      const login=typeof data.login==='string'?data.login.trim().toLowerCase():''
      const password=data.password
      check(/^[a-z0-9_]{3,24}$/.test(login),'账号需 3 至 24 位英文字母、数字或下划线')
      check(typeof password==='string'&&password.length>=8&&password.length<=128,'密码需 8 至 128 位')
      let uid:string
      if(op==='register'){
        check(password===data.confirmation,'两次输入的密码不一致')
        const name=nickname(data.name||login.slice(0,16))
        const salt=randomBytes(16).toString('hex')
        const secret=(await makeKey(password,salt)).toString('hex')
        uid=randomUUID()
        check(db.prepare('INSERT OR IGNORE INTO users(id,login,name,salt,secret) VALUES(?,?,?,?,?)').run(uid,login,name,salt,secret).changes,'账号已使用')
      }else{
        const u=db.prepare('SELECT * FROM users WHERE login=?').get(login) as User|undefined
        const hash=await makeKey(password,u?.salt??'no-user')
        check(u&&db.prepare('SELECT 1 FROM users WHERE id=? AND secret=?').get(u.id,u.secret)&&timingSafeEqual(hash,Buffer.from(u.secret,'hex')),'账号或密码错误')
        check(!blocked(u.id),'账号已封禁，请联系管理员')
        uid=u.id
      }
      const session=randomBytes(32).toString('hex')
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),uid,now+30*86400000)
      prune(now)
      return {token:session,...state(uid,now)}
    }
    const uid=auth(token,now)
    prune(now)
    if(op==='logout'){
      db.prepare('DELETE FROM sessions WHERE key=?').run(digest(String(token)))
      waiting.delete(uid)
      for(const [id,i] of invites)if(i.from===uid)invites.delete(id)
      return {ok:true}
    }
    // 只用已认证的用户编号，旧设备的空档或离线存档不能清空服务端进度。
    if(op==='endgames'){
      check(validProgress(data.progress),'闯关进度格式错误')
      db.exec('BEGIN IMMEDIATE')
      try{
        const previous=db.prepare('SELECT progress FROM endgames WHERE uid=?').get(uid)
        const progress=mergeProgress(JSON.parse(String(previous?.progress??'{}')),data.progress)
        const text=JSON.stringify(progress)
        if(previous?.progress!==text)db.prepare('INSERT OR REPLACE INTO endgames VALUES(?,?)').run(uid,text)
        db.exec('COMMIT')
        return {progress}
      }catch(e){db.exec('ROLLBACK');throw e}
    }
    if(op==='library')return library(uid)
    if(op==='put')return put(uid,data.item as SyncItem)
    if(op==='profile')db.prepare('UPDATE users SET name=? WHERE id=?').run(nickname(data.name),uid)
    else if(op==='queue'){
      check(free(uid),'请先完成当前对局')
      if(!waiting.has(uid))waiting.set(uid,{start:now,alive:now,key:digest(String(token)),tier:find(uid)!.ladder.tier})
      search(uid,now)
    }else if(op==='cancel')waiting.delete(uid)
    else if(op==='state')search(uid,now)
    else if(op==='answer'){
      const id=String(data.id),i=invites.get(id)
      check(i&&(i.to===uid||i.from===uid&&!data.agree),'邀请已失效')
      if(data.agree)pair(i.from,i.to,false,now)
      invites.delete(id)
    }else{
      const other=db.prepare('SELECT id FROM users WHERE login=?').get(String(data.login).trim().toLowerCase())?.id
      check(typeof other==='string'&&other!==uid,'请输入对方的正确账号')
      const link=db.prepare('SELECT * FROM friends WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').get(uid,other,other,uid)
      if(op==='add'){
        check(!link,'已是好友或申请中')
        db.prepare('INSERT INTO friends(sender,receiver) VALUES(?,?)').run(uid,other)
      }else if(op==='accept'){
        check(link?.receiver===uid&&!link.accepted,'没有待处理的申请')
        db.prepare('UPDATE friends SET accepted=1 WHERE sender=? AND receiver=?').run(other,uid)
      }else if(op==='remove'){
        db.prepare('DELETE FROM friends WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').run(uid,other,other,uid)
        for(const [id,i] of invites)if([uid,other].includes(i.to)&&[uid,other].includes(i.from))invites.delete(id)
      }else if(op==='invite'){
        check(!blocked(other)&&link?.accepted&&free(uid)&&free(other)&&!waiting.has(uid),'请确认好友关系并先结束当前对局或排队')
        check(![...invites.values()].some(i=>i.from===uid),'已有邀请等待回应')
        invites.set(randomUUID(),{from:uid,to:other,key:digest(String(token)),until:now+120000})
      }else throw new RoomError('操作无效')
    }
    return state(uid,now)
  }
  return {call,auth,close:()=>db.close()}
}
