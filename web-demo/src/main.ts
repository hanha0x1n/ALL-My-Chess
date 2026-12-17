// 启动同机对局主页。加载公共样式和根组件后，把界面放进 index.html 的 #app。
// 查找走棋、悔棋或结算流程时，从 App.vue 继续看。
import { createApp } from 'vue'
import './style.css'
import App from './App.vue'

createApp(App).mount('#app')
