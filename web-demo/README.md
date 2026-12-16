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

## v0.5 从 Git 重建网页

如果换一台电脑，先安装 Node.js（含 npm）和 Git，再取回仓库。本次验证使用 Node.js v26.15.0、npm 11.21.3 和 Windows PowerShell 命令。网页仍展示 v0.4 的回合样例，v0.5 验收的是构建过程。

### 哪些文件需要保存

| 文件 | 作用 | 来源 |
| --- | --- | --- |
| `index.html`、`src/`、`public/` | 网页入口、源代码和静态资源 | Git |
| `vite.config.ts`、`tsconfig*.json` | Vue 插件和 TypeScript 配置 | Git |
| `package.json` | 定义命令和所需依赖的版本范围 | Git |
| `package-lock.json` | 记录安装解析出的具体版本及依赖关系 | Git |
| `node_modules/` | Vue、Vite 等实际安装的文件 | `npm.cmd ci` |
| `dist/` | 可以部署的网页和静态资源 | `npm.cmd run build` |

日常改界面时编辑 `src/App.vue`。直接改 `dist` 会在重新构建时丢失。主动添加新依赖时用 `npm.cmd install 包名`，核对并提交清单和锁文件的变更。按现有锁文件恢复环境时用 `npm.cmd ci`。

### 在独立目录复核

在仓库根目录 `02-code` 的 PowerShell 中运行以下命令。它只导出当前提交里的 web-demo，未提交的修改不会进入副本。每次使用新的临时目录，避免影响正在开发的项目。

```powershell
$dir = Join-Path $env:TEMP ("chess-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $dir -ErrorAction Stop | Out-Null
git archive --format=tar -o "$dir/source.tar" HEAD web-demo
if ($LASTEXITCODE) { throw "Git 导出失败" }
tar.exe -xf "$dir/source.tar" -C $dir
if ($LASTEXITCODE) { throw "解包失败" }
Push-Location -LiteralPath "$dir/web-demo" -ErrorAction Stop
try {
    Get-Location
    if ((Test-Path node_modules) -or (Test-Path dist)) { throw "副本不干净" }
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw "安装依赖失败" }
    npm.cmd run build
    if ($LASTEXITCODE) { throw "构建失败" }
    Select-String -Path index.html,dist/index.html -Pattern '<script|stylesheet'
} finally {
    Pop-Location
}
```

缺少缓存时，安装需要联网。已缓存全部依赖时，可在 `ci` 后加 `--offline` 验证离线安装。临时副本保留在上面打印的位置，测试结束后可以移除该副本。

### 怎么判断成功

1. 安装和构建都正常结束。项目的 build 脚本先运行 `vue-tsc -b` 做类型检查，通过后再运行 `vite build`。
2. 源码入口指向 `/src/main.ts`，构建入口指向 `/assets/` 下的 JS 和 CSS。文件名里的哈希可能随内容变化。
3. 如需验证交互，在同一终端中运行以下两行，打开显示的 Local 地址。点击一次后应显示黑将、红方 1 步、黑方 0 步。按 Ctrl+C 停止预览。

```powershell
Set-Location -LiteralPath "$dir/web-demo"
npm.cmd run preview
```

预览服务读取上次生成的 `dist`。修改源码后想立即看效果，用 `npm.cmd run dev`。想更新预览内容，重新运行构建。
