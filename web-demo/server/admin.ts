// 管理入口独立运行。只绑定本机，启动时生成一次随机口令，进程退出后自然失效。
import {createServer} from 'node:http'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {openDatabase} from './platform.ts'
import {manage} from './adminData.ts'
import {tiers} from '../src/ranking.ts'
export function adminServer(file:string,key:string){
  const db=openDatabase(file)
  const assets=new Map(['/','/panel.js','/panel.css'].map((url,i)=>[url,{
    type:['text/html','text/javascript','text/css'][i],
    data:readFileSync(new URL('./'+['panel.html','panel.js','panel.css'][i],import.meta.url))
  }]))
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const send=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))}
    const host='127.0.0.1:'+req.socket.localPort
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!=='http://'+host)return send(403,{error:'仅允许本机访问'})
    const asset=assets.get(req.url??'')
    if(asset&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':asset.type+'; charset=utf-8'}).end(asset.data)
      return
    }
    if(req.method!=='POST'||req.url!=='/manage'||req.headers['content-type']!=='application/json')return send(404,{error:'请求无效'})
    const expected=Buffer.from('Bearer '+key),actual=Buffer.from(req.headers.authorization??'')
    if(!key||expected.length!==actual.length||!timingSafeEqual(expected,actual))return send(401,{error:'管理口令无效，请查看启动窗口'})
    try{
      let raw=''
      req.setEncoding('utf8')
      for await(const part of req){
        raw+=part
        if(raw.length>4096)return send(413,{error:'请求过长'})
      }
      const input=JSON.parse(raw)
      const result=await manage(db,input)
      send(200,{...result,tiers})
    }catch(e){
      send(400,{error:e instanceof Error&&/^[\u4e00-\u9fa5]/.test(e.message)?e.message:'操作未完成，请刷新重试'})
    }
  })
  server.once('close',()=>db.close())
  return server
}
if(import.meta.main){
  const key=randomBytes(24).toString('base64url')
  adminServer(process.env.CHESS_DB||'.platform/chess.sqlite',key).listen(5224,'127.0.0.1',()=>{
    console.log('本机管理台 http://127.0.0.1:5224/   按 Ctrl+C 关闭')
    console.log('本次管理口令（仅供本人使用） '+key)
  })
}
