# 中国象棋网页样例

v0.7.3 提供九纵十横棋盘、32 枚木纹棋子和棋盘内的“绝杀”动效。红方先行。当前允许自由走子，吃将或帅模拟绝杀，尚未接入正式规则。

## v0.8 棋盘坐标单元测试

在 web-demo 目录的 PowerShell 中运行 `npm.cmd test`。本机用 Node.js v26.15.0 验证，无需启动网页、连接手机或额外安装测试框架。应用界面仍显示 v0.7.3。

- `src/game.ts` 的 `position(row, column)` 把合法的行、列换成编号。左上角为 (0, 0)，从左到右、从上到下编号。
- `tests/position.test.ts` 用 `node:test` 分组，每条 `strictEqual(实际值, 预期值)` 都检查一次结果。红炮所在的 (7, 1) 前面有 7 行，每行 9 个点，同一行再向右走 1 个点，所以预期编号为 64。
- 前三组分别检查第一行、换行和红炮坐标。第四组按顺序数完 90 个点。四组全部通过时应看到 `pass 4` 和 `fail 0`。这里只检查有效坐标的编号，不验证棋子摆放、走法或输入越界。

### 怎样读失败报告

如果第一行通过，第二行首点却得到 10，先检查每行跨过的点数。错误报告中的 `actual` 是函数算出的结果，`expected` 是预期值。报告里的测试文件行号指向发现差异的断言，计算逻辑在 `src/game.ts` 中。修复后重跑全部测试。


## v0.7.3 交互验收

1. 选红車、换选红馬、再点红馬取消。选子有轻响和抬升，放回有落子声。点击空位或对方棋子不会凭空发声。
2. 选红兵再点空位，落子时听到木质敲击。白圈和白光分别标出起点和落点。选黑子检查抬升和绿色角标。悔棋应恢复初始局面。
3. 选中棋子后点击“预览绝杀”，等待约 1.65 秒或点棋盘跳过，确认原局面和选中状态保留。
4. 红炮吃黑将。棋盘中央显示金色“绝杀”，随后显示红方获胜。返回棋盘后无法走棋或悔棋，重播不会解锁。
5. 再来一局，先走红兵，再用黑砲吃红帅。动效相同，结算为黑方获胜。
6. 手机安装测试包后断网重启，核对字形、音效和结果。记录设备、系统版本和实测情况。

### 在哪里修改

- src/game.ts 管理棋局。交叉点从左上角 0 到右下角 89 编号。
- src/components/ChessBoard.vue 绘制棋盘、棋子和选中状态。tools/render_pieces.py 使用 Pillow、NumPy 和 Noto Serif SC 生成 public/pieces.png 和 public/pieces-small.png，构建时直接使用成品。
- src/pieceSound.ts 通过 Web Audio 合成拿起和放下两种声音。
- src/App.vue 负责交互和结算，src/components/Finale.vue 在棋盘中央播放通用动效。旧短片保留在 tools/films 下，安装包不包含视频。

### v0.7.3 复测重点

对照红馬检查红炮、黑砲和双方的車。各字按红馬可见笔画的宽高统一，保留木盘直径和点击范围。选中时底部绿光减淡，抬升、四角和上一步白光保持原样。

### 拿放音效（未通过验收）

v0.7.2 试用反馈有两项问题，合成音质不理想，拿起和放下的声音有明显延迟。v0.7.3 暂留原音效，两项均未解决。

- 待开发者提供拿起、放下两份素材后，接入本地资源，检查音频起始静音和加载时机。
- 单独检查落子播放代码里预设的 190 毫秒等待与落盘动画是否同步。实际出声延迟尚未测量。
- 在网页与安卓真机分别复测首次拿起、连续换选、取消和落子。确认音色和同步感后再关闭问题。

### 后续调整

继续打磨选中标记。普通绝杀沿用棋盘内的两字动效，待能识别固定杀法后再为对应杀法设计专属特效或短片。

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
