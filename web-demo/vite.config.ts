// 配置网页开发服务器和打包工具。Vue 插件把 .vue 组件编译成浏览器可执行的代码。
// 开发和正式构建共用这份配置。
import { createRoom } from './server/room.ts'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // 服务跟随开发或预览进程启动，不会被编进浏览器或 APK。
  plugins: [vue(), {
    name: 'local-friend-room',
    configureServer(server) {
      const rooms = createRoom()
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
