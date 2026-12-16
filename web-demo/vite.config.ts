// 配置网页开发服务器和打包工具。Vue 插件把 .vue 组件编译成浏览器可执行的代码。
// 开发和正式构建共用这份配置。
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
})
