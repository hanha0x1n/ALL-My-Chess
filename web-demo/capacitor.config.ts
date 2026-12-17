// 让 Capacitor 找到应用标识、显示名称和网页构建目录。
// 同步到 Android 前须先构建 dist，项目的 android:sync 脚本会依次完成两步。
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.allmychess.demo',
  appName: '象棋演示',
  webDir: process.env.CHESS_WEB_DIR || 'dist',
}

export default config
