# v4.1 对局素材清单

对局模块只读取走子和结算结果。素材加载不阻塞选子，胜负由 game.ts 判定。所有图片随网页和 Android 安装包离线交付。

| 用途 | 位置或来源 | 不可用时 |
| --- | --- | --- |
| 高清棋子 | public/pieces.png，ChessPiece.vue 按阵营和种类截取 | 换用小图 |
| 小图棋子 | public/pieces-small.png，屏幕密度不超过 1.5 时优先 | 换用大图 |
| 备用棋子 | pieceAtlas.ts 选择图片，ChessPiece.vue 读取 pieces.ts 的棋名 | 加载中或两图都失败，显示带红黑汉字的圆盘 |
| 山水背景 | public/mountains.jpg，首页、棋盘、沙盘及公共背景共用 | 保留底色、渐变与棋盘线 |
| 首页装饰 | HomeScreen.vue 内联飞鸟与太阳，静物取自高清棋子图 | 缺图时只省略装饰棋子 |
| 棋盘与按钮 | BoardGrid.vue、BoardActions.vue 等内联 SVG 与样式 | 无外部图片请求 |
| 拿起、落下、悔棋 | pieceSound.ts 通过 Web Audio 合成，回放复用 | 无音频设备或权限时静音继续 |
| 吃子、将军等语音与音乐 | 尚无录音，v4.2 起单独接入 | 保留局面和文字反馈 |
| 通用绝杀 | Finale.vue 内联图形和动画，可跳过，到时结算 | 禁用动画也会结算 |
| 专属杀法视频 | 尚无视频，预留到 v4.10 | 现阶段统一使用通用绝杀 |

棋子图分两行，每行七列。上黑下红，依次为车、马、象、士、将、炮、兵。替换时同步更新两种分辨率。public/icons.svg 和 favicon.svg 为模板遗留，当前对局没有引用。

## 验证方法

在 web-demo 完成 npm.cmd run build 后，运行 node tests/mediaFlow.cjs dist。脚本使用项目已有的 Playwright 和 Edge 环境，通过浏览器拦截资源模拟缺图，不改动磁盘文件。分别检查两档互换、全缺时的 32 枚棋子、关闭音频后的将死与回放。
