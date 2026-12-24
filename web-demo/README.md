# 中国象棋 · 开发与运行

[返回项目首页](../README.md) · [源码阅读指南](阅读指南.md) · [联机与管理说明](好友联机.md) · [素材清单](MEDIA.md)

网页和 Android 共用 Vue 3、TypeScript 前端。Vite 负责网页开发与构建，Capacitor 将网页装入 Android 应用。账号、排位和联机裁判运行在单独的 Node.js 服务中，APK 可独立运行单机玩法。

## 1. 准备环境

以下命令使用 Windows PowerShell，在本机用 Node.js v26.15.0 验证。项目用到 Node.js 内置的 SQLite 和 TypeScript 支持。换电脑时，把示例路径改为实际的 `web-demo` 目录。

```powershell
Set-Location -LiteralPath 'E:\ALL-my-chess\02-code\web-demo'
node --version
npm.cmd ci
```

首次安装或锁文件变化时运行 `npm.cmd ci`。它会按 `package-lock.json` 重新安装依赖，替换现有的 `node_modules`。

**从 Git 取回源码后，还要准备引擎文件。** [引擎准备脚本](tools/engine.mjs)从仓库外的 `../../03-素材/引擎/` 读取下列文件。目录按本机布局排列，`02-code` 与 `03-素材` 同级。

```text
ALL-my-chess/
├─ 02-code/
│  └─ web-demo/
└─ 03-素材/
   └─ 引擎/
      ├─ Pikafish-2026-09-06/
      │  ├─ pikafish.nnue
      │  ├─ Copying.txt
      │  ├─ NNUE-License.md
      │  ├─ AUTHORS
      │  └─ Pikafish.2026-09-06.7z    （Android 另需）
      └─ pikafish-wasm-v0.1.0/
         ├─ pikafish.js
         └─ pikafish.wasm
```

`dev` 和 `build` 会自动准备网页引擎。若出现找不到文件或校验失败，先对照上面的目录、文件名和版本。Android 构建还会用 `tar` 从压缩包提取 ARM64 引擎。

## 2. 选择启动方式

| 用途 | 命令 | 账号数据 |
| --- | --- | --- |
| 修改代码，保存后查看效果 | `npm.cmd run dev` | `.platform/dev.sqlite` |
| 检查构建产物 | 先运行 `npm.cmd run build`，再运行 `npm.cmd run preview` | 仅在内存中，关闭预览后清空 |
| 持久保存测试账号，联调管理台 | 按下方步骤运行 `npm.cmd run rooms` | 默认使用 `.platform/chess.sqlite` |

开发或预览时，打开终端显示的 Local 地址。选「游客进入 → 系统设置 → 本机双人 → 开始对局」，将红兵向前走一步，确认轮到黑方。按 Ctrl+C 停止服务。

### 启动 v14.2 独立试玩服务

如果 [试玩页](http://127.0.0.1:5227/) 已能打开，可直接使用。首次启动或代码有变化时，在 `web-demo` 运行下列命令。已有本版构建时可跳过前两行。

```powershell
npm.cmd run build -- --outDir dist-v142
if ($LASTEXITCODE) { throw '网页构建失败' }
$env:CHESS_WEB_DIR = 'dist-v142'
$env:CHESS_ROOM_PORT = '5227'
npm.cmd run rooms
```

服务默认只监听本机。未设置上面两个变量时，`rooms` 读取 `dist`，端口为 `5180`。重启服务会清空房间和排队，已写入 SQLite 的账号和战绩保留。不同端口的浏览器本地存档彼此独立。

### 手机与电脑联机

手机上的 `127.0.0.1` 指手机自己。网页使用当前网站。APK 的账号服务由打包者在构建前设置 `VITE_SERVER_URL`，填写独立游戏服务的 HTTPS 根地址。登录只需账号和密码，注册另需确认密码。管理台与游戏使用同一份数据库。普通房间允许游客创建或加入。未预设服务的开发包不能注册或重新登录，手动填入的房间地址只用于普通房。

手机浏览器同网试玩、跨网测试及服务版本检查见[好友联机](好友联机.md)。本版房间协议为 `11150`，两端和服务端请使用相同版本。

## 3. 在本机管理账号

双击 [启动本机管理台.cmd](启动本机管理台.cmd)，或在另一个 PowerShell 窗口进入 `web-demo` 后运行 `npm.cmd run admin`。打开 [本机管理台](http://127.0.0.1:5224/)，输入启动窗口显示的临时口令。关闭管理服务后口令失效。管理端口仅供本机使用，请勿对外转发。

- 按账号、昵称或完整 ID 搜索，查看排位战绩、段位和有效会话。修改前核对账号，填写原因后确认，可在操作日志中复查。
- 可改昵称、纠正段位、重置密码、强制下线、封禁或解封。重置密码、强制下线和封禁都会注销该账号的登录会话。
- 如果查不到刚注册的账号，先看上表。管理台默认读取独立服务的数据库。要查看开发库，在启动管理台的终端先设置 `$env:CHESS_DB = '.platform/dev.sqlite'`。使用自定义数据库时，独立服务和管理台应指向同一文件。

## 4. 运行测试

```powershell
npm.cmd test
```

该命令运行 `tests/*.test.ts`，无需启动网页或连接手机。只检查某一部分时，可单独执行下列命令。

```powershell
node --test tests/position.test.ts
node --test tests/update13.test.ts tests/reveal.test.ts
node --test tests/admin.test.ts tests/platform.test.ts tests/ranking.test.ts
```

第一个例子检查坐标。左上角编号为 0，右下角为 89。红炮位于第 7 行、第 1 列（从 0 开始），编号为 `7 × 9 + 1 = 64`。后两组覆盖创造规则、揭棋、战术、账号和排位。失败时先看断言中的 `actual` 和 `expected`，再用对应文件单独复测。

首页「残局闯关」包含 100 道连将题与 50 道开放题。optimal 是验题用的最短红方胜步，limit 是最短胜步的 2 倍，最后一手先判胜，否则立即计一次失败，unlock 是 5 至 20 次的失败门槛。题号排序和存档 ID 分离，旧题不清档。棋题在 src/endgames.ts，限步搜索在 src/endgameSolver.ts，页面在 src/components/EndgameChallenge.vue。运行 `npm test` 会逐题遍历黑方应手。用 `node tests/endgameFlow.cjs dist-v121 "$env:TEMP\chess-endgame" --all` 可在浏览器依次通关。省略 --all 则只测关键流程。

闯关进度沿用 xiangqi.endgames.v1 和账号 ID 后缀。src/challengeStore.ts 在登录、进选关、结算、恢复联网时同步。server/platform.ts 依登录凭证在 SQLite 的 endgames 表中按账号保存。src/endgameProgress.ts 按固定关卡 ID 合并，保留任一端通关和较大失败次数。离线两端同时失败可能少计，重复上传不会重复计数。游客只能手动导入。使用持久服务测试跨版本保留，Vite 的临时服务重启不保留账号。升级时请同时重启网页服务，保留 .platform/chess.sqlite。用 `node tests/progressFlow.cjs dist-v121 "$env:TEMP\chess-progress"` 可在隔离环境验证跨端同步。

实战和本局回放由 tactics.ts 按优先级选一个杀法。matchAudio.ts 只播一次所选杀法名，普通绝杀只播「绝杀」。MateScene.vue 先展示「绝杀」，再展示杀法动画或视频，切换画面不触发语音。全部 18 种杀法均有独立视频。同时命中时可切换，播放失败则显示名称。普通棋局、残局闯关和复盘通过 useMoveNotice.ts 共用落子提示。复盘逐手向前、AI 模拟和沙盘只播通用绝杀，不播专属视频。历史静态预览、后退、后台分析和退出模拟不触发播报。

浏览器交互测试另需 Playwright 和 Edge。已有 `dist-v121` 后，可运行 `node tests/platformFlow.cjs dist-v121 "$env:TEMP\chess-platform"` 检查注册、匹配、同步与游客隔离。此脚本使用临时预览服务。

### 普通对局复盘

v14.1 的「六维图」在普通人机、房间、排位及历史复盘共用。reviewCoach.ts 给实战着法分类，reviewRadar.ts 将差、劣、中、优、AI 分别记为 0、40、80、95、100，每个维度将红黑双方符合条件的实战着法合在一起，每手等权取平均并四舍五入。ReviewRadar.vue 展示样本和代表手，优先定位评分最低的失误，否则定位最高分。分值是本作对五档评语的换算，与皮卡鱼局面分不同。

- 开局统计全局前 12 手。残局以走前双方車马炮合计不超过 4 枚为准。
- 进攻看实战或推荐能将军、获胜，或走前走后存在己方杀棋。防守看应将、面临杀棋或走前落后至少 150 分。
- 战术看特殊杀法、抽子、捉双、串打、闪击、打死車及实战或首选可吃大子。计算以实战或首选变化至少 3 手、前 5 手内至少两手吃子或将军为样本。
- 同一手可归入多项。缺分不统计，零分保留。变化只用于分类，不增加实战手数。切换筛选、模拟和沙盘都不改图表。不会新增引擎搜索或写入账号资料。

用 `node tests/reviewFlow.cjs dist-v121 "$env:TEMP\chess-review"` 检查人机终局、历史直达复盘、静态终局、从第一手回放、重炮杀、复盘沙盘与返回。浏览器需要本机皮卡鱼资源和跨源隔离，Android 使用原生引擎。网页首次使用需能加载引擎资源。

复盘按局面逐手分析，优先计算当前手。目标深度 14，每个局面最多搜索约 2 秒。评分从红方视角绘图，数字是引擎估值。默认先看好差棋，选中历史手数进入时保留手数。前 12 手一般分歧以 150 / 300 分划分劣与差，明确亏子或来回浪费步数及后续阶段采用 80 / 200 分。错过杀机和新陷入杀势另判。合理布局评中。有效战术、抓住漏招和已验证的弃子等亮点评优，关键手命中首选评 AI。普通挂角马、卧槽马将军不单独加分。

「AI 模拟」从走前开始，保留皮卡鱼最多八手合法后续，可暂停、重播和切换变化。若首选大子送到可被吃的位置，尝试用价值最低的合法吃子者接受，再搜索一次。评语只说明演示的分支，未穷举所有应手。分析只在本次复盘期间保留。

## 5. 构建 Android 调试包

本机使用 Android Studio 自带的 JDK、Android SDK 37 和项目内的 Gradle Wrapper。最低 API 为 26，原生引擎使用 ARM64。建议新开一个 PowerShell 窗口，避免前面设置的版本目录影响同步。

```powershell
Set-Location -LiteralPath 'E:\ALL-my-chess\02-code\web-demo'
$env:ANDROID_HOME = 'E:\Android\Sdk'
$env:JAVA_HOME = 'E:\Android\Studio\jbr'
$env:CHESS_WEB_DIR = 'dist'
# 联网版先在本机设定环境变量 VITE_SERVER_URL，指向游戏服务。不要填管理台地址。
npm.cmd run android:sync
if ($LASTEXITCODE) { throw '网页构建或同步失败' }
.\android\gradlew.bat -p android :app:assembleDebug
```

`android:sync` 会构建网页并复制到原生工程。修改前端后需要重新同步。生成的调试包位于 `android/app/build/outputs/apk/debug/app-debug.apk`。v14.2 的应用 ID 为 `com.allmychess.demo`，版本编号为 `53`。临时网址停用后请停止使用旧联网包，换正式网址后重新构建和分发。

安装后先断网，以游客身份完成一局并查看「本局回放」。再联网，用测试账号验证登录、跨端匹配和历史对局。记录手机型号、系统版本和实际结果。

## 6. 从哪里开始读代码

| 想了解的内容 | 入口 |
| --- | --- |
| 应用启动、登录、选局 | [main.ts](src/main.ts) → [App.vue](src/App.vue) → [AccountEntry.vue](src/components/AccountEntry.vue) / [HomeScreen.vue](src/components/HomeScreen.vue) |
| 棋盘显示、走法与终局 | [ChessBoard.vue](src/components/ChessBoard.vue)、[game.ts](src/game.ts)、[棋规与验收](棋规与验收.md) |
| 揭棋、创造规则与技能 | [variant.ts](src/variant.ts)、[variantMoves.ts](src/variantMoves.ts)、[variantSkills.ts](src/variantSkills.ts) |
| 走棋提示与战术语音 | [tacticalBoard.ts](src/tacticalBoard.ts)、[tactics.ts](src/tactics.ts)、[战术与播报](战术与播报.md) |
| 普通人机与变体 AI | [engine.ts](src/engine.ts)、[variantAI.ts](src/variantAI.ts)、[人机与摆棋](人机与摆棋.md) |
| 房间、账号与管理 | [match.ts](server/match.ts)、[platform.ts](server/platform.ts)、[adminData.ts](server/adminData.ts) |
