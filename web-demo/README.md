# 中国象棋网页样例

v0.4 验证回合切换。点击“模拟行棋”后，帅和将交替显示，双方步数随之更新。“重新开始”恢复红方先行。此处尚未实现棋盘与走法判断。

## 在 PowerShell 中运行

进入 web-demo 目录，在首次使用或依赖变化时执行 npm.cmd ci。此命令按锁文件重新安装依赖，会替换该目录已有的 node_modules。

- npm.cmd run dev 启动开发服务。打开终端显示的 Local 地址，保持终端运行，按 Ctrl+C 停止。
- npm.cmd run build 执行类型检查，将构建结果写入 dist。
- npm.cmd run preview 在本地预览构建结果。

## 文件分工

index.html 提供挂载点，src/main.ts 挂载 App.vue。src/App.vue 负责状态、交互与组件样式，src/style.css 提供全局样式。

Git 保存源码、配置、package.json 和 package-lock.json。node_modules 可通过安装恢复，dist 可通过构建恢复。
