# v14.2 对局素材清单

对局模块只读取走子和结算结果。素材加载不阻塞选子，胜负由 game.ts 判定。所有图片、语音、音乐和短片随网页和 Android 安装包离线交付。

| 用途 | 位置或来源 | 不可用时 |
| --- | --- | --- |
| 好友快捷语音 | public/voice/chat0.wav 至 chat3.wav，按 roomProtocol.ts 的顺序播放 | 仍显示文字 |
| 高清棋子 | public/pieces.png，ChessPiece.vue 按阵营和种类截取 | 换用小图 |
| 小图棋子 | public/pieces-small.png，屏幕密度不超过 1.5 时优先 | 换用大图 |
| 备用棋子 | pieceAtlas.ts 选择图片，ChessPiece.vue 读取 pieces.ts 的棋名 | 加载中或两图都失败，显示带红黑汉字的圆盘 |
| 山水背景 | public/mountains.jpg，首页、棋盘、沙盘及公共背景共用 | 保留底色、渐变与棋盘线 |
| 首页装饰 | HomeScreen.vue 内联飞鸟与太阳，静物取自高清棋子图 | 缺图时只省略装饰棋子 |
| 棋盘与按钮 | BoardGrid.vue、BoardActions.vue 等内联 SVG 与样式 | 无外部图片请求 |
| 拿起、落下、悔棋 | pieceSound.ts 通过 Web Audio 合成，回放复用 | 无音频设备或权限时静音继续 |
| 吃子、将军等语音与音乐 | public/voice 下 26 段战术与杀法语音，另有 4 段快捷对话，共 30 段本地合成 WAV，public/river.mp3 为原创五声音阶循环，默认关闭音乐 | 保留局面和文字反馈 |
| 通用绝杀 | ChessBoard.vue 按将死局面触发 MateScene.vue，先播放 Finale.vue 特效 | 禁用动画也会结算 |
| 专属杀法视频 | public/finales 下 18 段原创 MP4，按杀法键名取用 | 特效后播放。失败时显示杀法文字，跳过、超时均可结算 |

棋子图分两行，每行七列。上黑下红，依次为车、马、象、士、将、炮、兵。替换时同步更新两种分辨率。public/icons.svg 和 favicon.svg 为模板遗留，当前对局没有引用。

## 验证方法

在 web-demo 完成 npm.cmd run build 后，运行 node tests/mediaFlow.cjs dist。脚本使用项目已有的 Playwright 和 Edge 环境，通过浏览器拦截资源模拟缺图，不改动磁盘文件。分别检查两档互换、全缺时的 32 枚棋子、关闭音频后的将死与回放。

## 替换和重新生成

日常构建直接带上已生成的文件。替换语音时沿用原文件名，检查“車”“将”的发音。重炮读 chóng pào（二声、四声），tools/voice.ps1 用“崇炮”合成 battery.wav，界面保留“重炮”。当前用本机 Microsoft Kangkang 合成测试音，公开分发前需复核使用条件或换成已获授权的录音。拿放音效仍由 pieceSound.ts 合成，待补真人实录。

以下两步会覆盖同名素材，只在需要重新生成时使用。先在安装对应中文语音的 Windows PowerShell 中运行 `.\tools\voice.ps1`，再在具备 numpy、Pillow、imageio-ffmpeg 的 Python 环境运行 `python tools/score.py`。后者还会处理语音前后静音。自录文件请提前备份。

新增十二段由 `python tools/render_finishes.py` 生成，脚本只写入对应的无声视频。专属短片为 640 × 360、24 帧每秒、2.5 秒的无声 H.264 视频，语音另由 matchAudio.ts 播放。对应顺序及测试见[战术与播报](战术与播报.md)。
