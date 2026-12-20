// 独立测试入口。仅托管构建产物 dist 和房间接口，开发服务器与源文件不对外提供。
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { createRoom } from './room.ts'

const types:Record<string,string>={
  '.wasm':'application/wasm','.nnue':'application/octet-stream','.txt':'text/plain','.md':'text/plain',
  '.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css',
  '.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png','.wav':'audio/wav',
  '.mp3':'audio/mpeg','.mp4':'video/mp4','.woff2':'font/woff2','.webp':'image/webp',
}
// 允许独立预览版与原有服务并存。只允许项目内约定的构建目录。
const dir=process.env.CHESS_WEB_DIR||'dist'
const port=Number(process.env.CHESS_ROOM_PORT||5180)
if(!/^dist(?:-v[0-9]+)?$/.test(dir)||!Number.isInteger(port)||port<1024||port>65535)throw Error('房间服务路径或端口无效')
const room=createRoom(true,process.env.CHESS_DB||'.platform/chess.sqlite')
const server=createServer((req,res)=>room.handle(req,res,async()=>{
  const path=req.url?.split('?')[0]
  const name=path==='/'?'index.html':path?.slice(1)??''
  const mime=types[extname(name)]
  if (req.method==='GET' && mime && /^[a-zA-Z0-9_./-]+$/.test(name) && !name.includes('..') && !name.startsWith('/')) {
    try {
      const content=await readFile(new URL('../'+dir+'/'+name,import.meta.url))
      res.setHeader('Cross-Origin-Opener-Policy','same-origin')
      res.setHeader('Cross-Origin-Embedder-Policy','require-corp')
      res.setHeader('X-Content-Type-Options','nosniff')
      res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache'}).end(content)
      return
    } catch { /* 只返回统一的未找到提示。 */ }
  }
  res.writeHead(404).end()
}))
server.once('close',room.close)
// 仅在明确选择局域网模式时监听网卡。公网隧道只转发默认回环入口。
const lan=process.argv.includes('--lan')
server.listen(port,lan?'0.0.0.0':'127.0.0.1',()=>console.log(lan?'局域网已开放，使用本机局域网地址及端口 '+port:'中国象棋房间服务 http://127.0.0.1:'+port+'/'))
