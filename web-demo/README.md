# 中国象棋网页样例

v0.7.1 提供九纵十横的完整棋盘、32 枚棋子和本地绝杀短片。红方先行。当前验证双端交互，允许自由走子，尚未接入正式象棋规则。

## v0.7.1 交互验收

1. 选中红車，换选红馬，再点一次红馬取消。点棋子边缘也应落在同一个交叉点上。
2. 选红兵，点空位。白点和细圈标出起点，白色光环标出落点。选一枚黑子，检查抬升和青绿角标。点击“悔棋”应恢复初始局面。
3. 选中棋子后点“预览绝杀”，按当前行棋方播放对应短片，跳过或等待 3.5 秒，应回到同一局面并保留选中状态。
4. 重新开始，先点红炮再点黑将。播完或跳过均应显示红方获胜。返回后棋盘和悔棋均锁定，重播不会解锁。“再来一局”重置全部棋子。
5. 红方先走一枚兵到空位，然后选黑砲吃红帅。黑方获胜应显示月夜版，红方获胜应显示赤日版。
6. 真机安装后断网重启，重复以上操作。记录手机型号、系统版本和异常现象。

### 在哪里修改

- src/game.ts 建立初始局面和回合状态。交叉点按行从左上 0 到右下 89 编号。
- src/components/ChessBoard.vue 绘制棋盘，放置 90 个可点位置和 32 枚棋子，向父组件报告点位。
- src/App.vue 处理选中、换手、悔棋、结果与视频。自由吃将只用于模拟触发。
- public/finale.mp4 和 public/finale-black.mp4 分别为红方与黑方的原创无声短片，public/mountains.jpg 为配套背景。棋子字形由 tools/render_pieces.py 生成至 public/pieces.png，避免手机回退到其他字体。制作脚本 tools/render_film.py 使用 Python、Pillow、NumPy、imageio-ffmpeg 和 Windows 本机字体。成品已随仓库提供，构建无需运行脚本。

下方 v0.5 与 v0.6 的回合按钮属于历史版本。当前用上面的点选流程验收，打包命令不变。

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

## 构建、预览与部署

| 目的 | 怎么做 | 如何确认 |
| --- | --- | --- |
| 在电脑上开发 | 用 npm.cmd run dev 启动开发服务 | 保存 App.vue 后，打开的开发页面随之更新 |
| 生成可交付文件 | 用 npm.cmd run build 生成 dist | dist/index.html 引用构建后的 JS 和 CSS |
| 本地验收 | 用 npm.cmd run preview 查看 dist | 能模拟行棋并重置。改源码后要重新构建才会更新预览 |
| 发布静态网页（后续） | 将 dist 目录里的内容部署到静态托管服务 | 关闭本机服务，其他设备仍能通过托管地址访问新版本 |
| Android 真机调试（v0.6 目标） | 用 Capacitor 同步 dist 到 Android 工程，再构建并安装调试包 | 断开电脑，手机仍能独立启动并操作回合样例 |

Git 保存已提交的源码和配置。dist 只代表最近构建的内容，不能代替版本历史。提交、合并或打标签本身都不会把本项目发布到网上。当前未配置自动部署。

网页和 Android 应用共用前端源码。单机样例可直接读取安装包内的网页资源，不依赖电脑上的 localhost。以后的在线对局还需要单独运行的后端服务。

参考 [Capacitor 开发流程](https://capacitorjs.com/docs/basics/workflow)。

## v0.6 将网页装进 Android 调试包

本阶段的示例叫“象棋演示”，应用 ID 是 `com.allmychess.demo`。它用于测试回合切换，暂未实现完整对局。最低 API 为 26，编译和目标 API 为 37。

### 文件分工

- `src/App.vue` 管理回合和按钮，网页与 Android 共用。
- `capacitor.config.ts` 指定应用名称、ID 和网页目录 `dist`。未配置远程服务器，应用从安装包读取网页。
- `android/` 保存 Capacitor 生成的原生工程。它已存在，后续无需再次执行 `cap add android`。应用名和 ID 如有变更，也要同步修改原生工程。
- `android/variables.gradle` 管理 SDK 版本，`android/app/build.gradle` 定义包名、安装版本和构建类型。
- `android/app/src/main/assets/public/` 是网页副本，由同步操作生成。直接修改这里会在下一次同步时丢失。

### 在 PowerShell 中重建

进入 web-demo。如果刚从 Git 取回项目，先运行 `npm.cmd ci`。本机安装路径如下，换电脑时按实际位置修改。环境变量只在当前 PowerShell 及其子进程内生效。

```powershell
Set-Location E:\ALL-my-chess\02-code\web-demo
$env:ANDROID_HOME = 'E:\Android\Sdk'
$env:JAVA_HOME = 'E:\Android\Studio\jbr'
npm.cmd run android:sync
if ($LASTEXITCODE) { throw '网页构建或同步失败' }
.\android\gradlew.bat -p android :app:assembleDebug
```

`android:sync` 先运行网页构建，再执行 `cap sync android`，把成品复制到原生工程并更新插件。修改 Vue 代码后也要执行这一步。若想使用 Android Studio，可运行 `npm.cmd run android:open` 打开已有工程。

构建成功后，调试包位于 `android/app/build/outputs/apk/debug/app-debug.apk`。调试签名用于本地验证。签名密钥、SDK 路径、Gradle 缓存和 APK 不提交 Git。

### 在手机上验收

用文件传输工具把自己生成的 APK 传到手机并安装。关闭电脑上的开发服务，手机断网后重新启动应用。初始应显示红帅，点击“模拟行棋”后应显示黑将、红方 1 步、黑方 0 步。点击“重新开始”后恢复红帅和 0 步。记录手机系统版本和实测结果。
