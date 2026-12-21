import {platform} from './platform.ts'
import {variantVersion} from '../src/roomProtocol.ts'
// HTTP 入口。一次等待最多 8 秒，局面、消息或在线状态有变化就提前返回。
// 进程只在内存中保存房间。口令和席位凭证不写入 URL、日志或广播。
import type { IncomingMessage, ServerResponse } from 'node:http'
import { Room, RoomError, roomNumber } from './match.ts'

export function createRoom(standalone=false,file=':memory:') {
  const rooms=new Map<string,Room>()
  const hub=platform(rooms,file)
  const limits=new Map<string,{until:number; count:number}>()
  const timer=setInterval(()=>{
    const now=Date.now()
    for (const [code,room] of rooms) {
      room.tick(now)
      if (room.closed || Object.values(room.players).every(p=>now-p.seen>3600000)) rooms.delete(code)
    }
    for (const [key,limit] of limits) if (now>limit.until) limits.delete(key)
  },500)
  timer.unref()

  async function dispatch(req:IncomingMessage,res:ServerResponse,path:string) {
    const reply=(data:unknown,status=200)=>{
      if (!res.destroyed) res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))
    }
    // 同源浏览器及打包后的 Capacitor WebView。独立服务也能放在 HTTPS 反向代理后。
    const origin=req.headers.origin
    const host=req.headers.host
    if (origin==='https://localhost') {
      res.setHeader('Access-Control-Allow-Origin',origin)
      res.setHeader('Access-Control-Allow-Headers','Content-Type')
      res.setHeader('Access-Control-Allow-Methods','POST, GET, OPTIONS')
    } else if (origin && origin!=='http://'+host && origin!=='https://'+host) {
      return reply({error:'不接受此来源'},403)
    }
    if (req.method==='OPTIONS') return res.writeHead(204).end()
    if (req.method==='GET' && path==='status') return reply({service:'xiangqi',version:variantVersion,roomOptions:true,standalone})
    if (req.method!=='POST' || req.headers['content-type']!=='application/json') return reply({error:'请求格式错误'},400)
    let raw=''
    req.setEncoding('utf8')
    for await (const part of req) {
      raw+=part
      if (raw.length>(path==='platform'?260000:8192)) return reply({error:'请求过长'},413)
    }
    let data
    try { data=JSON.parse(raw) } catch { return reply({error:'请求格式错误'},400) }
    if (!data || typeof data!=='object') return reply({error:'缺少内容'},400)
    const now=Date.now()
    if(path==='platform'){
      const login=data.op==='login'||data.op==='register'
      const key=(login?'login:':'hub:')+(req.socket.remoteAddress??'')
      const rate=limits.get(key)??{until:now+60000,count:0}
      limits.set(key,rate)
      if(++rate.count>(login?24:600))return reply({error:'请求过于频繁，请稍后再试'},429)
      return reply(await hub.call(data,now))
    }
    let code=data.code
    if (path!=='create' && (typeof code!=='string' || !/^[1-9][0-9]{3}$/.test(code)))
      return reply({error:'房间号必须为 4 位数字'},path==='join'?400:410)
    if (path==='create' || path==='join') {
      const key=req.socket.remoteAddress ?? ''
      const limit=limits.get(key) ?? {until:now+60000,count:0}
      limits.set(key,limit)
      if (++limit.count>45) return reply({error:'请求频繁，请稍后重试'},429)
      if (path==='create') {
        if (rooms.size>=100) throw new RoomError('测试服务已满')
        code=roomNumber(rooms)
        const fresh=new Room(data.password??'',now,data.variantVersion===variantVersion)
        if((data.setup!==undefined||data.untimed)&&data.variantVersion!==variantVersion)throw new RoomError('请升级至 v11.15 后再开特殊房间')
        // 先校验整套选项再公布房号。自定义局面和时限不会短暂退回默认开局。
        if(data.setup!==undefined||data.fen!==undefined||data.preset!==undefined||data.untimed!==undefined)
          fresh.act(fresh.host,'initial',0,{type:'configure',preset:data.preset===undefined?0:data.preset,opening:[],setup:data.setup,fen:data.fen,untimed:data.untimed},now)
        rooms.set(code,fresh)
      }
      const room=rooms.get(code)
      if (!room) throw new RoomError('房间号不存在')
      if(room.managed)throw new RoomError('请通过棋友大厅进入')
      const guest=path==='join'?room.join(data.password??'',now,data.variantVersion===variantVersion):room.host
      return reply({ticket:{code,token:guest.token},view:room.view(guest,now)})
    }
    const room=rooms.get(code)
    const player=room && Object.values(room.players).find(p=>p.token===data.token)
    if (!room || !player || room.closed) return reply({error:'房间已解散或席位已失效'},410)
    if(player.uid&&hub.auth(data.session,now)!==player.uid)throw new RoomError('请用原账号重新登录')
    room.touch(player,now)
    room.tick(now)
    if (path==='act') {
      room.act(player,data.id,data.rev,data.action,now)
      if (room.closed) rooms.delete(code)
      if (data.action.type==='leave') return reply({left:true})
    } else if (path==='watch') {
      // 重连不带 seq。旧页面的请求可能还在代理处等待，先释放同席位的旧监听。
      if(data.seq===undefined)player.wake?.()
      if (room.seq===data.seq) {
        if (player.wake) return reply({error:'另一个页面正在接收本局消息'},429)
        await new Promise<void>(resolve=>{
          const wake=()=>{
            clearTimeout(timeout)
            res.off('close',wake)
            if (player.wake===wake) player.wake=undefined
            resolve()
          }
          const timeout=setTimeout(wake,8000)
          res.once('close',wake)
          player.wake=wake
        })
      }
    } else return reply({error:'接口不存在'},404)
    if (room.closed || !Object.values(room.players).includes(player)) return reply({error:'房间已解散或席位已失效'},410)
    room.tick(Date.now())
    reply({view:room.view(player,Date.now())})
  }
  function handle(req:IncomingMessage,res:ServerResponse,next:()=>void) {
    if (!req.url?.startsWith('/api/room/')) return next()
    res.setHeader('Cache-Control','no-store')
    dispatch(req,res,req.url.slice(10)).catch(error=>{
      if (res.destroyed) return
      const known=error instanceof RoomError
      res.writeHead(known?409:500,{'Content-Type':'application/json'}).end(JSON.stringify({error:known?error.message:'服务暂时不可用'}))
    })
  }
  return {handle,close:()=>{clearInterval(timer);hub.close()}}
}
