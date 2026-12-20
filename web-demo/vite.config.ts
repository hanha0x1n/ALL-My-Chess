// 配置网页开发服务器和打包工具。Vue 插件把 .vue 组件编译成浏览器可执行的代码。
// 开发和正式构建共用这份配置。
import { createRoom } from './server/room.ts'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
const headers = { 'Cross-Origin-Opener-Policy':'same-origin', 'Cross-Origin-Embedder-Policy':'require-corp' }
export default defineConfig({
  server:{headers,fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.platform/**']}},
  preview:{headers},
  // 服务跟随开发或预览进程启动，不会被编进浏览器或 APK。
  plugins: [vue(), {
    name:'offline-computer-match',
    writeBundle(options) {
      const dir=options.dir!
      const manifest=readdirSync(dir,{recursive:true,withFileTypes:true})
        .filter(e=>e.isFile() && /\.(html|js|css|png|jpg|svg|mp3|mp4|wav|wasm|nnue)$/.test(e.name) && e.name!=='sw.js')
        .map(e=>resolve(e.parentPath,e.name).slice(resolve(dir).length).replaceAll('\\','/')).sort()
      const hash=createHash('sha256')
      for(const name of manifest) hash.update(name).update(readFileSync(dir+name))
      const version='chess-v6-'+hash.digest('hex').slice(0,16)
      const head='const manifest='+JSON.stringify(manifest)+', cacheName='+JSON.stringify(version)+'\n'
      writeFileSync(resolve(dir,'sw.js'),head+readFileSync('tools/offline.js','utf8'))
    },
  }, {
    name: 'local-friend-room',
    configureServer(server) {
      const rooms = createRoom(false,'.platform/dev.sqlite')
      server.middlewares.use(rooms.handle)
      server.httpServer?.once('close', rooms.close)
    },
    configurePreviewServer(server) {
      const rooms = createRoom()
      server.middlewares.use(rooms.handle)
      server.httpServer?.once('close', rooms.close)
    },
  }],
})
